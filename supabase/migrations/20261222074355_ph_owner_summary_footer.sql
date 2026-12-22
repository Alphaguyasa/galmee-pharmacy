-- ph_owner_summary.extra gains the evening summary's one-action footer (core_bot_16 contract):
-- when any item is under its reorder level, {"key":"restock","count":<items>,"path":"/stock/buy-list"}.
-- Same columns, same rows; only `extra` gets the extra key. Apply after core_bot_16.
create or replace view public.ph_owner_summary with (security_invoker = true) as
 WITH bounds AS (
         SELECT x.d AS day,
            (x.d::timestamp without time zone AT TIME ZONE 'Africa/Addis_Ababa'::text) AS t0,
            ((x.d + 1)::timestamp without time zone AT TIME ZONE 'Africa/Addis_Ababa'::text) AS t1
           FROM ( SELECT (now() AT TIME ZONE 'Africa/Addis_Ababa'::text)::date AS d) x
        )
 SELECT t.id AS tenant_id,
    b.day,
    COALESCE(s.n, 0::bigint)::integer AS tx_count,
    COALESCE(s.total, 0::numeric)::numeric(14,2) AS sales_total,
    COALESCE(p.cash, 0::numeric)::numeric(14,2) AS cash_total,
    COALESCE(s.credit, 0::numeric)::numeric(14,2) AS credit_total,
    COALESCE(o.owed, 0::numeric)::numeric(14,2) AS owed_total,
    COALESCE(e.expiring, 0::bigint)::integer AS attention_count,
    jsonb_build_object('telebirr_total', COALESCE(p.telebirr, 0::numeric)::numeric(14,2), 'other_total', COALESCE(p.other, 0::numeric)::numeric(14,2), 'low_stock_count', COALESCE(e.low, 0::bigint), 'expiring_value', COALESCE(e.value, 0::numeric)::numeric(14,2), 'override_count', COALESCE(ov.n, 0::bigint), 'override_total', COALESCE(ov.total, 0::numeric)::numeric(14,2))
      || CASE WHEN COALESCE(e.low, 0::bigint) > 0
              THEN jsonb_build_object('footer', jsonb_build_object('key', 'restock', 'count', e.low, 'path', '/stock/buy-list'))
              ELSE '{}'::jsonb END AS extra
   FROM tenants t
     CROSS JOIN bounds b
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(sa.total) AS total,
            sum(GREATEST(sa.total - sa.paid, 0::numeric)) AS credit
           FROM sales sa
          WHERE sa.tenant_id = t.id AND sa.created_at >= b.t0 AND sa.created_at < b.t1) s ON true
     LEFT JOIN LATERAL ( SELECT sum(pa.amount) FILTER (WHERE pa.method = 'cash'::pay_method) AS cash,
            sum(pa.amount) FILTER (WHERE pa.method = 'telebirr'::pay_method) AS telebirr,
            sum(pa.amount) FILTER (WHERE pa.method <> ALL (ARRAY['cash'::pay_method, 'telebirr'::pay_method])) AS other
           FROM payments pa
          WHERE pa.tenant_id = t.id AND pa.created_at >= b.t0 AND pa.created_at < b.t1 AND (pa.ref_table = 'sales'::text OR pa.ref_table IS NULL AND pa.customer_id IS NOT NULL)) p ON true
     LEFT JOIN LATERAL ( SELECT sum(cb.balance) FILTER (WHERE cb.balance > 0::numeric) AS owed
           FROM customer_balances cb
          WHERE cb.tenant_id = t.id) o ON true
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE v.qty_on_hand > 0::numeric AND v.days_left < 30) AS expiring,
            count(*) FILTER (WHERE v.qty_on_hand < v.reorder_level) AS low,
            sum(v.value_expired + v.value_30) AS value
           FROM ph_item_expiry v
          WHERE v.tenant_id = t.id) e ON true
     LEFT JOIN LATERAL ( SELECT count(*) AS n,
            sum(co.amount_over) AS total
           FROM ph_credit_overrides co
          WHERE co.tenant_id = t.id AND co.created_at >= b.t0 AND co.created_at < b.t1) ov ON true
  WHERE t.vertical = 'pharmacy'::vertical;
