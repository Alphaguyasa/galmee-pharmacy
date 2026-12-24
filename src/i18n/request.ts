import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "./config";

export default getRequestConfig(async ({ locale: asked }) => {
  const store = await cookies();
  const cookieLocale = store.get(LOCALE_COOKIE)?.value;
  // A paper or message in another language than the screen asks for its own: getTranslations({ locale, ... }).
  const locale = isLocale(asked) ? asked : isLocale(cookieLocale) ? cookieLocale : defaultLocale;

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: "Africa/Addis_Ababa",
  };
});
