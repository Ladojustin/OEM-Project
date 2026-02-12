import React from "react";
import HighlightedPDF from './HighlightedPDF';

export default function InvoiceDeliveryViewer({ invoiceFile, deliveryFile, highlights = [] }) {
  const renderViewer = (file, fileHighlights = []) => {
    if (!file) return <p style={{ color: '#555' }}>No file to display</p>;

    // If file is a Blob (uploaded in session)
    if (file instanceof File || file instanceof Blob) {
        const url = URL.createObjectURL(file);
        return <HighlightedPDF file={url} highlights={fileHighlights} />;
    }

    // If file is a URL (from server)
    return <HighlightedPDF file={file} highlights={fileHighlights} />;
  };

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>Invoice & Delivery Viewer</h1>
      <p style={styles.subHeading}>View submitted Invoice and Delivery PDFs/XMLs</p>

      <div style={styles.uploadGrid}>
        <div style={styles.uploadCard}>
          <h3 style={styles.cardHeader}>Invoice</h3>
          <div style={styles.viewer}>
            {renderViewer(invoiceFile, highlights)}
          </div>
        </div>

        <div style={styles.uploadCard}>
          <h3 style={styles.cardHeader}>Delivery / GRN</h3>
          <div style={styles.viewer}>
            {renderViewer(deliveryFile)}
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: { 
    padding: '40px', 
    minHeight: '100vh', 
    fontFamily: 'Arial, sans-serif', 
    background: 'linear-gradient(135deg, #f8fafc, #eef2ff)' 
  },
  heading: { 
    fontSize: '30px', 
    fontWeight: 'bold', 
    marginBottom: '8px' 
  },
  subHeading: { 
    color: '#555', 
    marginBottom: '28px' 
  },
  uploadGrid: { 
    display: 'grid', 
    gridTemplateColumns: '1fr 1fr', 
    gap: '24px' 
  },
  uploadCard: { 
    background: '#fff', 
    borderRadius: '16px', 
    padding: '20px', 
    boxShadow: '0 10px 25px rgba(0,0,0,0.08)', 
    display: 'flex', 
    flexDirection: 'column',
    height: '700px'
  },
  cardHeader: {
    marginTop: 0,
    marginBottom: '16px',
    color: '#1f2937',
    fontSize: '20px',
    fontWeight: '600'
  },
  viewer: { 
    flex: 1,
    width: '100%', 
    borderRadius: '12px', 
    overflow: 'hidden',
    border: '1px solid #e5e7eb'
  },
};