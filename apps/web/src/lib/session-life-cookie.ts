import { formatSessionLife, type SessionLife } from "@rm/platform/session";

export const SESSION_LIFE_COOKIE = "rm_session";

/** The mark outlives the session it describes, so an ended one is recognised as ended. */
export const sessionLifeCookie = (life: SessionLife) => ({
  name: SESSION_LIFE_COOKIE,
  value: formatSessionLife(life),
  options: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 400 * 24 * 60 * 60, // the most browsers keep a cookie
  },
});
