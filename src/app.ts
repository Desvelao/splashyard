import app from '../app.json' with { type: 'json' };

/** What players see. app.json is the only place with the name. */
export const APP_NAME: string = app.name;
/** Begins the names of what is stored in browsers, so changing it signs everybody out. */
export const APP_ID: string = app.id;

/** Set while building, see vite.config.ts. */
declare const __APP_VERSION__: string | undefined;
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
