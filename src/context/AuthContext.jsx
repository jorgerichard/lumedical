import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { authLogin, authLogout, getProfile } from '../services/api';
const AuthContext=createContext();
export function AuthProvider({ children }) {
 const [user,setUser]=useState(null);
 const [loading,setLoading]=useState(false);
 const [initializing,setInitializing]=useState(true);
 const generation=useRef(0);
 const clear=useCallback(()=>{generation.current++;setUser(null);setInitializing(false)},[]);
 useEffect(()=>{
   // Remove state from the legacy bearer-token implementation, not used by this build.
   localStorage.removeItem('token');localStorage.removeItem('user');
   const current=++generation.current;
   const handler=()=>clear();
   window.addEventListener('auth:logout',handler);
   getProfile().then(r=>{if(generation.current===current)setUser(r.data.user??null)}).catch(()=>{if(generation.current===current)setUser(null)}).finally(()=>{if(generation.current===current)setInitializing(false)});
   return ()=>{generation.current++;window.removeEventListener('auth:logout',handler)};
 },[clear]);
 const login=async(email,password,otp)=>{
  setLoading(true);const current=++generation.current;
  try{const response=await authLogin(email,password,otp);if(generation.current===current){setUser(response.data.user??null);setInitializing(false)}return response}
  finally{setLoading(false)}
 };
 const logout=async()=>{await authLogout();clear()};
 // token is only a boolean compatibility flag for existing route guards, not a credential.
 return <AuthContext.Provider value={{user,token:!!user,loading,initializing,login,logout}}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext)}
