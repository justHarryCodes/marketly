/** One "Name: value" pair per line, as typed by sellers. Lines without both parts are ignored. */
export function parseSpecs(input: string | undefined) {
  return (input ?? "").split("\n").flatMap((line) => {
    const at = line.indexOf(":");
    const name = line.slice(0, at).trim().slice(0, 60);
    const value = line.slice(at + 1).trim().slice(0, 200);
    return at > 0 && name && value ? [{ name, value }] : [];
  }).slice(0, 30);
}
