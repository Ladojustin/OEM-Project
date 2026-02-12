import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import OEMContractPlatform from './OEMContractManagementApp';
import InvoiceDeliveryComparePage from './InvoiceDeliveryComparePage';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <OEMContractPlatform />
    <App />
     <InvoiceDeliveryComparePage />
  </React.StrictMode>
);
reportWebVitals();
