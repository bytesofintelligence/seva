import { createContext, useContext } from 'react';

/**
 * True for screens drawn above the custom tab bar ((tabs)/_layout.tsx).
 * The tab bar already keeps clear of the phone's home-gesture area, so those
 * screens mustn't add their own bottom safe-area gap: it showed as a blank
 * strip above the tab bar's line, hiding content.
 */
export const AboveTabBarContext = createContext(false);
export const useAboveTabBar = () => useContext(AboveTabBarContext);
