import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import Lab from './ai/Lab';
import Workbench from './coach/Workbench';
import './styles.css';

const mode = new URLSearchParams(window.location.search).get('mode');
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{mode === 'baseline' ? <App /> : mode === 'lab' ? <Lab /> : <Workbench />}</React.StrictMode>,
);
