import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

(window as unknown as { __VICE_COAST_MOUNTED__?: boolean }).__VICE_COAST_MOUNTED__ = true;
createRoot(document.getElementById('root')!).render(<App />);
