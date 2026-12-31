import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import './styles/components.css';
import App from './app/App';

const container = document.getElementById('root');
if (container === null) throw new Error('找不到根节点 #root');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
