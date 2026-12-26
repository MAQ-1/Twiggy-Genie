import React from "react";

// Tests load React's server build, which lacks this. Icon and image modules call it while loading.
// Import this file before any module that uses them.
Object.assign(React, { createContext: () => ({}) });
