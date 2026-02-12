import React, { useState } from "react";
import InvoiceDeliveryComparePage from "./InvoiceDeliveryComparePage";

export default function DocumentUploadDashboard() {
  const [files, setFiles] = useState({
    contract: null,
    po: null,
    delivery: null,
    invoice: null,
  });

  const [comparisonResults, setComparisonResults] = useState([]);
  const [highlightData, setHighlightData] = useState([]);
  const [highlightedPdfUrl, setHighlightedPdfUrl] = useState(null);
  const [webhookStatus, setWebhookStatus] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleFileChange = (type, file) => {
    setFiles({ ...files, [type]: file });
  };

  const sendWebhook = async (data) => {
    try {
      const webhookPayload = {
        timestamp: new Date().toISOString(),
        document_type: "invoice_delivery_comparison",
        status: data.mismatches.length === 0 ? "MATCH" : "MISMATCH",
        mismatch_count: data.mismatches.length,
        mismatches: data.mismatches,
        invoice_url: data.highlighted_invoice_url,
        summary: {
          invoice_lines: data.invoice_data?.lines?.length || 0,
          delivery_lines: data.delivery_data?.length || 0,
          issues_found: data.mismatches.map(m => ({
            description: m.invoice_line || m.invoice_value,
            issue: m.field === 'quantity' ? 'Quantity exceeds delivery' : 'Missing in delivery'
          }))
        }
      };

      // Mock webhook endpoint
      const webhookResponse = await fetch("http://localhost:5000/mock-erp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(webhookPayload)
      });

      const webhookResult = await webhookResponse.json();
      console.log("Webhook sent successfully:", webhookResult);
      
      // Show webhook status in UI
      setWebhookStatus({
        sent: true,
        timestamp: new Date().toLocaleTimeString(),
        payload: webhookPayload
      });
      
    } catch (error) {
      console.error("Webhook failed:", error);
      setWebhookStatus({
        sent: false,
        error: error.message
      });
    }
  };

  const handleSubmit = async () => {
    if (!files.invoice || !files.delivery) {
      alert("Please upload both Invoice and Delivery files!");
      return;
    }

    setIsLoading(true);
    const formData = new FormData();
    formData.append("invoice", files.invoice);
    formData.append("delivery", files.delivery);

    try {
      const response = await fetch("http://localhost:5000/compare", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (response.ok) {
        // Store mismatches and highlights
        setComparisonResults(data.mismatches || []);
        setHighlightData(data.highlights || []);
        setHighlightedPdfUrl(data.highlighted_invoice_url);
        
        // Show alert based on mismatches
        if (data.mismatches.length === 0) {
          alert("✅ Invoice and Delivery match successfully!");
        } else {
          alert(`⚠ Found ${data.mismatches.length} mismatch(es) between Invoice and Delivery`);
        }
        
        // Send webhook if there are mismatches
        if (data.mismatches.length > 0) {
          await sendWebhook(data);
        }
        
      } else {
        alert(data.error || "Error comparing files");
      }
    } catch (err) {
      console.error(err);
      alert("Server error. Check console for details.");
    } finally {
      setIsLoading(false);
    }
  };

  const Card = ({ title, description, accept, type }) => (
    <div style={styles.card}>
      <h3 style={styles.cardTitle}>{title}</h3>
      <p style={styles.cardDesc}>{description}</p>

      <input
        type="file"
        accept={accept}
        onChange={(e) => handleFileChange(type, e.target.files[0])}
        style={styles.input}
      />

      {files[type] && (
        <p style={styles.fileName}>✔ {files[type].name}</p>
      )}
    </div>
  );

  return (
    <div style={styles.page}>
      <h1 style={styles.heading}>OEM Contract Management – Document Upload</h1>
      <p style={styles.subHeading}>
        Upload procurement documents to enable contract-driven reconciliation
      </p>

      <div style={styles.grid}>
        <Card
          title="Contract Document"
          description="Upload signed OEM contract (PDF)"
          accept="application/pdf"
          type="contract"
        />

        <Card
          title="Purchase Order"
          description="Upload PO issued under contract (PDF)"
          accept="application/pdf"
          type="po"
        />

        <Card
          title="Delivery / GRN"
          description="Upload goods receipt or delivery note (PDF)"
          accept="application/pdf"
          type="delivery"
        />

        <Card
          title="Invoice"
          description="Upload supplier invoice (PDF or XML)"
          accept="application/pdf,application/xml,text/xml"
          type="invoice"
        />
      </div>
      
      <div style={styles.footer}>
        <button
          style={{...styles.primaryBtn, ...(isLoading ? styles.disabledBtn : {})}}
          onClick={handleSubmit}
          disabled={isLoading}
        >
          {isLoading ? "Processing..." : "Submit Documents"}
        </button>
      </div>

      {/* Webhook Status Display */}
      {webhookStatus && (
        <div style={styles.webhookContainer}>
          <h3 style={styles.webhookTitle}>
            {webhookStatus.sent ? "✅ Webhook Sent" : "❌ Webhook Failed"}
          </h3>
          {webhookStatus.sent ? (
            <>
              <p>Time: {webhookStatus.timestamp}</p>
              <details style={styles.webhookDetails}>
                <summary>View Webhook Payload</summary>
                <pre style={styles.webhookPayload}>
                  {JSON.stringify(webhookStatus.payload, null, 2)}
                </pre>
              </details>
            </>
          ) : (
            <p style={{color: '#dc2626'}}>Error: {webhookStatus.error}</p>
          )}
        </div>
      )}

      {/* Comparison Results Table */}
      {comparisonResults.length > 0 && (
        <div style={styles.resultsContainer}>
          <h3 style={styles.resultsTitle}>⚠ Mismatched Items</h3>
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Field</th>
                  <th style={styles.th}>Invoice</th>
                  <th style={styles.th}>Delivery</th>
                  <th style={styles.th}>Issue</th>
                </tr>
              </thead>
              <tbody>
                {comparisonResults.map((mismatch, idx) => (
                  <tr key={idx} style={idx % 2 === 0 ? styles.rowEven : styles.rowOdd}>
                    <td style={styles.td}>{mismatch.field}</td>
                    <td style={styles.td}>{mismatch.invoice_value || mismatch.invoice_line}</td>
                    <td style={styles.td}>{mismatch.delivery_value || mismatch.delivery_line}</td>
                    <td style={{...styles.td, color: '#dc2626', fontWeight: '500'}}>
                      {mismatch.field === 'quantity' ? 'Quantity exceeds delivery' : 'Missing in delivery'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PDF Viewer */}
      <InvoiceDeliveryComparePage
        invoiceFile={highlightedPdfUrl || files.invoice}
        deliveryFile={files.delivery}
        highlights={highlightData}
      />
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    padding: "40px",
    background: "linear-gradient(135deg, #f8fafc, #eef2ff)",
    fontFamily: "Arial, sans-serif",
  },
  heading: {
    fontSize: "32px",
    fontWeight: "bold",
    marginBottom: "8px",
    color: "#1e293b",
  },
  subHeading: {
    color: "#555",
    marginBottom: "32px",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: "24px",
  },
  card: {
    background: "#ffffff",
    borderRadius: "16px",
    padding: "24px",
    boxShadow: "0 10px 25px rgba(0,0,0,0.08)",
    transition: "transform 0.2s ease",
  },
  cardTitle: {
    fontSize: "18px",
    fontWeight: "600",
    marginBottom: "6px",
    color: "#1e293b",
  },
  cardDesc: {
    fontSize: "14px",
    color: "#666",
    marginBottom: "16px",
  },
  input: {
    width: "100%",
    padding: "8px",
    border: "1px solid #e2e8f0",
    borderRadius: "8px",
    fontSize: "14px",
  },
  fileName: {
    marginTop: "10px",
    fontSize: "13px",
    color: "#0f766e",
  },
  footer: {
    marginTop: "40px",
    textAlign: "right",
  },
  primaryBtn: {
    background: "#4f46e5",
    color: "#fff",
    border: "none",
    padding: "12px 28px",
    borderRadius: "10px",
    fontSize: "15px",
    cursor: "pointer",
    transition: "all 0.2s ease",
  },
  disabledBtn: {
    opacity: 0.6,
    cursor: "not-allowed",
  },
  resultsContainer: {
    marginTop: "40px",
    background: "#fff",
    borderRadius: "16px",
    padding: "24px",
    boxShadow: "0 10px 25px rgba(0,0,0,0.08)",
  },
  resultsTitle: {
    fontSize: "20px",
    fontWeight: "600",
    marginBottom: "20px",
    color: "#dc2626",
  },
  tableWrapper: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "14px",
  },
  th: {
    textAlign: "left",
    padding: "12px",
    backgroundColor: "#f8fafc",
    borderBottom: "2px solid #e2e8f0",
    color: "#475569",
    fontWeight: "600",
  },
  td: {
    padding: "12px",
    borderBottom: "1px solid #e2e8f0",
  },
  rowEven: {
    backgroundColor: "#fff",
  },
  rowOdd: {
    backgroundColor: "#f8fafc",
  },
  webhookContainer: {
    marginTop: "24px",
    background: "#f0f9ff",
    borderRadius: "12px",
    padding: "20px",
    border: "1px solid #bae6fd",
  },
  webhookTitle: {
    fontSize: "16px",
    fontWeight: "600",
    marginBottom: "12px",
    color: "#0369a1",
  },
  webhookDetails: {
    marginTop: "12px",
  },
  webhookPayload: {
    background: "#1e293b",
    color: "#e2e8f0",
    padding: "16px",
    borderRadius: "8px",
    overflowX: "auto",
    fontSize: "13px",
    marginTop: "8px",
  },
};