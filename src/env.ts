/** Dev-only hooks (window.__game / __menu) are exposed when running on this machine. */
export const DEV = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
