/** Whether two written names are one name: capitals and spaces do not count. A different spelling is a different name. */
export function sameName(a: string, b: string): boolean {
  const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
  return plain(a) === plain(b);
}
