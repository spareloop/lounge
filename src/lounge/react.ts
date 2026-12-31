// Stash provides React (18) and React Router (5) to plugins; a plugin must use
// Stash's copies so hooks and context work across the boundary.
import type * as ReactNS from 'react';

declare global {
  interface Window {
    PluginApi: any;
    Lounge?: any;
  }
}

export const PluginApi = window.PluginApi;
export const React: typeof ReactNS = PluginApi.React;
export const { useState, useEffect, useMemo, useRef, useContext, useCallback, createContext, Fragment } = React;
export const RR = PluginApi.libraries.ReactRouterDOM;
