import React, { useEffect, useState } from 'react';
import { Worker, Viewer } from '@react-pdf-viewer/core';
import { defaultLayoutPlugin } from '@react-pdf-viewer/default-layout';
import '@react-pdf-viewer/core/lib/styles/index.css';
import '@react-pdf-viewer/default-layout/lib/styles/index.css';

export default function HighlightedPDF({ file, highlights = [] }) {
  const defaultLayoutPluginInstance = defaultLayoutPlugin();
  const [containerRef, setContainerRef] = useState(null);
  const [scale, setScale] = useState(1);
  const [pageHeights, setPageHeights] = useState({});

  useEffect(() => {
    // Calculate scale when container is ready
    if (containerRef) {
      const resizeObserver = new ResizeObserver((entries) => {
        for (let entry of entries) {
          const containerWidth = entry.contentRect.width;
          // PDF viewer typically scales to fit width
          setScale(containerWidth / 800); // Adjust based on your needs
        }
      });

      resizeObserver.observe(containerRef);
      return () => resizeObserver.disconnect();
    }
  }, [containerRef]);

  // Group highlights by page
  const highlightsByPage = highlights.reduce((acc, highlight) => {
    const page = highlight.page || 0;
    if (!acc[page]) acc[page] = [];
    acc[page].push(highlight);
    return acc;
  }, {});

  return (
    <Worker workerUrl="https://unpkg.com/pdfjs-dist@3.4.120/build/pdf.worker.min.js">
      <div 
        ref={setContainerRef}
        style={{ 
          position: 'relative', 
          width: '100%', 
          height: '600px',
          border: '1px solid #e5e7eb',
          borderRadius: '8px',
          overflow: 'hidden'
        }}
      >
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
          <Viewer
            fileUrl={file}
            plugins={[defaultLayoutPluginInstance]}
          />
          
          {/* Overlay for highlights - only visible when PDF is rendered */}
          <div 
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              pointerEvents: 'none',
              zIndex: 10
            }}
          >
            {Object.entries(highlightsByPage).map(([pageNum, pageHighlights]) => (
              <div key={`page-${pageNum}`}>
                {pageHighlights.map((h, idx) => (
                  <div
                    key={`highlight-${pageNum}-${idx}`}
                    style={{
                      position: 'absolute',
                      border: '2px solid #ef4444',
                      backgroundColor: 'rgba(239, 68, 68, 0.2)',
                      borderRadius: '2px',
                      left: h.x * scale,
                      top: (h.y * scale) + (parseInt(pageNum) * 800), // Rough page offset
                      width: h.width * scale,
                      height: h.height * scale,
                      pointerEvents: 'none',
                      transition: 'all 0.2s ease',
                      boxShadow: '0 0 8px rgba(239, 68, 68, 0.5)',
                      zIndex: 20
                    }}
                    title={`Mismatch: ${h.mismatch_reason || 'quantity mismatch'}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Worker>
  );
}
