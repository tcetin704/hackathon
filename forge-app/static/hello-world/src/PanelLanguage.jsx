import React,{createContext,useContext} from 'react';
import {translatePanelText} from './panel-localization.mjs';
export {translatePanelText};
export const PanelLanguageContext=createContext('en');
export function usePanelTranslation(){
  const lang=useContext(PanelLanguageContext);
  return value=>translatePanelText(value,lang);
}
