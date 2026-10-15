import React,{createContext,useContext} from 'react';
const C=createContext({}); export const AlertProvider=({children})=><C.Provider value={{}}>{children}</C.Provider>; export const useAlerts=()=>useContext(C);
