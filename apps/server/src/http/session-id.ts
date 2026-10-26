/** Session ids accepted in URLs: F1 session keys, Jolpica lap-by-lap races, demo and game sessions. */
export const SESSION_ID = /^(\d{1,7}|jolpica-\d{4}-\d{1,2}|demo-[\w-]{1,32}|game-[0-9a-f]{16})$/;
