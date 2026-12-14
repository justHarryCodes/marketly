// A short list of product ids in a first-party cookie. It is user input: always validate.
export const RECENT_COOKIE = "mk_recent";
export const RECENT_MAX = 24;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const parseRecent = (value: string | undefined) =>
  [...new Set((value ?? "").split(".").filter((id) => UUID.test(id)))].slice(0, RECENT_MAX);
