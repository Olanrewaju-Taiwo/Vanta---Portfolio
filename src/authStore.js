/**
 * authStore.js — module-level JWT token store
 *
 * App.jsx writes the current Convex auth token here whenever it changes
 * (via useAuthToken + useEffect). authFetch() reads from here so every
 * outbound API call automatically carries the Bearer token without
 * threading it through component props.
 *
 * This is intentionally NOT a React context — it is a plain module so it
 * can be imported by utility functions outside the component tree.
 */

let _token = null;

/** Called by App.jsx when the Convex auth token changes. */
export const setToken = (t) => { _token = t; };

/** Returns the current JWT token, or null if the user is not signed in. */
export const getToken = () => _token;
