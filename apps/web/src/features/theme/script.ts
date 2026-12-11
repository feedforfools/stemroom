export const THEME_KEY = 'stemroom-theme';

// Runs in <head> before the first paint (UI-5): the page is dark unless the member chose light.
export const themeScript = `try{if(localStorage.getItem("${THEME_KEY}")==="light"){var c=document.documentElement.classList;c.remove("dark");c.add("light")}}catch(e){}`;
