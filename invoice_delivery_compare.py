from flask import Flask, request, jsonify, send_from_directory
import pdfplumber
import xml.etree.ElementTree as ET
from flask_cors import CORS
import fitz  # PyMuPDF
import os
import json
import shutil
from difflib import SequenceMatcher
from datetime import datetime

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "http://localhost:3000"}})

HIGHLIGHT_DIR = "static"
os.makedirs(HIGHLIGHT_DIR, exist_ok=True)

# ------------------- PDF / XML Extraction -------------------

def extract_text_from_pdf(file_path):
    """Extract raw text lines from PDF"""
    text_lines = []
    with pdfplumber.open(file_path) as pdf:
        for page in pdf.pages:
            text = page.extract_text()
            if text:
                text_lines.extend(text.split("\n"))
    return text_lines

def parse_invoice_lines(text_lines):
    """Parse invoice text lines to extract description, quantity, and unit price"""
    parsed_lines = []
    
    for line in text_lines:
        line = line.strip()
        if not line:
            continue
            
        parts = line.split()
        quantity = None
        unit_price = None
        description = line
        
        # Try to parse quantity and price from invoice line
        if len(parts) >= 2:
            # Check if last part looks like price ($50, 50.00, etc)
            if parts[-1].replace('$', '').replace('.', '').replace(',', '').isdigit():
                unit_price = parts[-1].replace('$', '')
                # Check if second last part is quantity
                if len(parts) >= 2 and parts[-2].replace('.', '').isdigit():
                    quantity = parts[-2]
                    description = ' '.join(parts[:-2])
                else:
                    description = ' '.join(parts[:-1])
            
            # Check if first part is quantity
            elif parts[0].replace('.', '').isdigit():
                quantity = parts[0]
                if len(parts) > 2 and parts[-1].replace('$', '').replace('.', '').isdigit():
                    unit_price = parts[-1].replace('$', '')
                    description = ' '.join(parts[1:-1])
                else:
                    description = ' '.join(parts[1:])
        
        parsed_lines.append({
            "description": description.strip(),
            "quantity": quantity,
            "unit_price": unit_price,
            "original_line": line
        })
    
    return parsed_lines

def extract_invoice_number(text_lines):
    """Extract invoice number from text lines"""
    for line in text_lines:
        line_lower = line.lower()
        if "invoice no" in line_lower or "invoice #" in line_lower or "invoice number" in line_lower:
            parts = line.split()
            for i, part in enumerate(parts):
                if "invoice" in part.lower() and i + 1 < len(parts):
                    return parts[i + 1].strip()
    return None

def extract_delivery_from_pdf(file_path):
    """Extract structured data from delivery PDF with quantity parsing"""
    delivery_lines = []
    
    with pdfplumber.open(file_path) as pdf:
        for page in pdf.pages:
            text = page.extract_text()
            if not text:
                continue
                
            lines = text.split('\n')
            
            for line in lines:
                line = line.strip()
                if not line or "delivery" in line.lower() or "number" in line.lower():
                    continue
                
                parts = line.split()
                quantity = None
                description = line
                
                # Try to parse quantity from delivery line
                if parts:
                    # Check if last part is a number (format: "Widget B 4")
                    if parts[-1].replace('.', '').isdigit():
                        quantity = parts[-1]
                        description = ' '.join(parts[:-1])
                    # Check if first part is a number (format: "4 Widget B")
                    elif parts[0].replace('.', '').isdigit():
                        quantity = parts[0]
                        description = ' '.join(parts[1:])
                
                # Only add if it looks like a line item (has quantity or reasonable length)
                if quantity or len(parts) > 1:
                    delivery_lines.append({
                        "description": description.strip(),
                        "quantity": quantity,
                        "original_line": line
                    })
    
    return delivery_lines

def extract_text_from_xml(file_path):
    """Extract structured data from XML invoice"""
    tree = ET.parse(file_path)
    root = tree.getroot()
    
    # Extract invoice number
    invoice_number = None
    for xpath in [".//invoice_number", ".//invoiceNo", ".//invoice-id", ".//InvoiceNumber"]:
        elem = root.find(xpath)
        if elem is not None:
            invoice_number = elem.text
            break
    
    lines = []
    # Find all line items
    for item in root.findall(".//line") or root.findall(".//item") or root.findall(".//lineItem"):
        # Try different field names
        description = None
        for field in ["description", "Description", "itemName", "product"]:
            elem = item.find(field)
            if elem is not None:
                description = elem.text
                break
        
        quantity = None
        for field in ["quantity", "Quantity", "qty"]:
            elem = item.find(field)
            if elem is not None:
                quantity = elem.text
                break
        
        unit_price = None
        for field in ["unit_price", "unitPrice", "UnitPrice", "price"]:
            elem = item.find(field)
            if elem is not None:
                unit_price = elem.text
                break
        
        if description:
            lines.append({
                "description": description,
                "quantity": quantity or "0",
                "unit_price": unit_price or "0"
            })
    
    return {
        "document_number": invoice_number,
        "lines": lines,
        "docType": "invoice"
    }

# ------------------- Compare Logic -------------------

def normalize_text(text):
    """Clean and normalize text for comparison"""
    if not text:
        return ""
    return str(text).strip().lower().replace("  ", " ")

def find_matching_line(invoice_line, delivery_lines):
    """Find matching delivery line by description similarity"""
    inv_desc = normalize_text(invoice_line.get("description", ""))
    if not inv_desc:
        return None
    
    best_match = None
    best_ratio = 0
    
    for idx, deliv_line in enumerate(delivery_lines):
        deliv_desc = normalize_text(deliv_line.get("description", ""))
        if not deliv_desc:
            continue
        
        # Calculate similarity ratio
        ratio = SequenceMatcher(None, inv_desc, deliv_desc).ratio()
        
        # Check if one contains the other
        if inv_desc in deliv_desc or deliv_desc in inv_desc:
            ratio = max(ratio, 0.8)
        
        if ratio > best_ratio and ratio > 0.6:
            best_ratio = ratio
            best_match = (idx, deliv_line)
    
    return best_match

def compare_invoice_delivery(invoice_data, delivery_lines):
    """Compare invoice and delivery documents"""
    mismatches = []
    
    # Get invoice lines
    if isinstance(invoice_data, dict) and "lines" in invoice_data:
        invoice_lines = invoice_data["lines"]
    else:
        invoice_lines = [{"description": line, "quantity": None, "unit_price": None} 
                        for line in invoice_data if line.strip()]
    
    print("\n=== COMPARISON DEBUG ===")
    print(f"Invoice lines: {len(invoice_lines)}")
    print(f"Delivery lines: {len(delivery_lines)}")
    
    for inv_idx, inv_line in enumerate(invoice_lines):
        if not inv_line.get("description"):
            continue
        
        # Find matching delivery line
        match_result = find_matching_line(inv_line, delivery_lines)
        
        if match_result:
            deliv_idx, deliv_line = match_result
            
            # Compare quantities
            inv_qty = inv_line.get("quantity")
            deliv_qty = deliv_line.get("quantity")
            
            print(f"\nComparing: '{inv_line['description']}' (Qty: {inv_qty}) vs '{deliv_line['description']}' (Qty: {deliv_qty})")
            
            try:
                inv_qty_float = float(inv_qty) if inv_qty and inv_qty != "None" else 0
                deliv_qty_float = float(deliv_qty) if deliv_qty and deliv_qty != "None" else 0
                
                if inv_qty_float > deliv_qty_float:
                    mismatches.append({
                        "field": "quantity",
                        "invoice_value": inv_qty,
                        "delivery_value": deliv_qty,
                        "invoice_line": inv_line["description"],
                        "delivery_line": deliv_line["description"],
                        "line_index": inv_idx,
                        "matched_line_index": deliv_idx
                    })
                    print(f"❌ MISMATCH: Invoice qty ({inv_qty}) > Delivery qty ({deliv_qty})")
                else:
                    print(f"✅ MATCH: Invoice qty ({inv_qty}) <= Delivery qty ({deliv_qty})")
                    
            except (ValueError, TypeError) as e:
                print(f"⚠ Could not compare quantities: {e}")
        else:
            # No matching delivery line
            mismatches.append({
                "field": "missing_in_delivery",
                "invoice_value": inv_line["description"],
                "delivery_value": "NOT FOUND",
                "invoice_line": inv_line["description"],
                "delivery_line": "No match found",
                "line_index": inv_idx
            })
            print(f"❌ NO MATCH found for: '{inv_line['description']}'")
    
    print(f"\nTotal mismatches found: {len(mismatches)}")
    return mismatches

# ------------------- Highlight PDF with Bounding Boxes -------------------

def highlight_pdf_with_bboxes(input_pdf, mismatches, output_pdf):
    """Highlight mismatched lines and return bounding box coordinates"""
    doc = fitz.open(input_pdf)
    highlight_data = []
    page_dimensions = []
    
    # Get page dimensions
    for page_num in range(len(doc)):
        page = doc[page_num]
        page_dimensions.append({
            "page": page_num,
            "width": page.rect.width,
            "height": page.rect.height
        })
    
    for mismatch in mismatches:
        search_text = mismatch.get("invoice_line", "")
        if not search_text:
            continue
        
        for page_num in range(len(doc)):
            page = doc[page_num]
            
            # Search for the full text first
            text_instances = page.search_for(search_text)
            
            # If not found, try first few words
            if not text_instances and len(search_text.split()) > 1:
                first_words = ' '.join(search_text.split()[:2])
                text_instances = page.search_for(first_words)
            
            for inst in text_instances:
                # Add highlight annotation
                highlight = page.add_highlight_annot(inst)
                highlight.set_colors(stroke=(1, 0, 0))
                highlight.set_opacity(0.3)
                highlight.update()
                
                # Store normalized coordinates (0-1 range)
                highlight_data.append({
                    "page": page_num,
                    "x": inst.x0 / page.rect.width,
                    "y": inst.y0 / page.rect.height,
                    "width": (inst.x1 - inst.x0) / page.rect.width,
                    "height": (inst.y1 - inst.y0) / page.rect.height,
                    "text": search_text,
                    "page_width": page.rect.width,
                    "page_height": page.rect.height,
                    "mismatch_reason": mismatch.get("field", "quantity_mismatch")
                })
                
                # Also highlight the quantity if available
                if mismatch.get("invoice_value"):
                    qty_text = str(mismatch["invoice_value"])
                    qty_instances = page.search_for(qty_text)
                    for qty_inst in qty_instances:
                        if abs(qty_inst.y0 - inst.y0) < 20:
                            qty_highlight = page.add_highlight_annot(qty_inst)
                            qty_highlight.set_colors(stroke=(1, 0, 0))
                            qty_highlight.set_opacity(0.3)
                            qty_highlight.update()
                            
                            highlight_data.append({
                                "page": page_num,
                                "x": qty_inst.x0 / page.rect.width,
                                "y": qty_inst.y0 / page.rect.height,
                                "width": (qty_inst.x1 - qty_inst.x0) / page.rect.width,
                                "height": (qty_inst.y1 - qty_inst.y0) / page.rect.height,
                                "text": qty_text,
                                "page_width": page.rect.width,
                                "page_height": page.rect.height,
                                "mismatch_reason": "quantity_mismatch"
                            })
    
    # Save the highlighted PDF
    doc.save(output_pdf)
    doc.close()
    
    return {
        "highlights": highlight_data,
        "page_dimensions": page_dimensions
    }

# ------------------- API Routes -------------------

@app.route("/compare", methods=["POST"])
def compare_files():
    try:
        invoice_file = request.files.get("invoice")
        delivery_file = request.files.get("delivery")

        if not invoice_file or not delivery_file:
            return jsonify({"error": "Both files are required"}), 400

        # Save files
        invoice_ext = invoice_file.filename.split('.')[-1].lower()
        delivery_ext = delivery_file.filename.split('.')[-1].lower()
        
        invoice_path = f"temp_invoice_{datetime.now().timestamp()}.{invoice_ext}"
        delivery_path = f"temp_delivery_{datetime.now().timestamp()}.{delivery_ext}"
        
        invoice_file.save(invoice_path)
        delivery_file.save(delivery_path)

        # Extract invoice data
        invoice_data = None
        if invoice_ext == 'pdf':
            invoice_lines = extract_text_from_pdf(invoice_path)
            invoice_data = {
                "document_number": extract_invoice_number(invoice_lines),
                "lines": parse_invoice_lines(invoice_lines),
                "docType": "invoice"
            }
        elif invoice_ext in ['xml', 'xml']:
            invoice_data = extract_text_from_xml(invoice_path)
        else:
            return jsonify({"error": "Invoice must be PDF or XML"}), 400

        # Extract delivery data
        delivery_lines = []
        if delivery_ext == 'pdf':
            delivery_lines = extract_delivery_from_pdf(delivery_path)
        else:
            return jsonify({"error": "Delivery must be PDF"}), 400

        # Compare documents
        mismatches = compare_invoice_delivery(invoice_data, delivery_lines)

        # Generate highlighted PDF
        highlighted_name = f"highlighted_{datetime.now().timestamp()}_{invoice_file.filename}"
        temp_highlighted_path = highlighted_name
        
        highlight_result = highlight_pdf_with_bboxes(
            invoice_path, 
            mismatches, 
            temp_highlighted_path
        )

        # Move to static folder
        final_path = os.path.join(HIGHLIGHT_DIR, highlighted_name)
        shutil.move(temp_highlighted_path, final_path)

        # Clean up temp files
        os.remove(invoice_path)
        os.remove(delivery_path)

        return jsonify({
            "mismatches": mismatches,
            "highlights": highlight_result["highlights"],
            "page_dimensions": highlight_result["page_dimensions"],
            "highlighted_invoice_url": f"http://localhost:5000/static/{highlighted_name}",
            "invoice_data": invoice_data,
            "delivery_data": delivery_lines
        })

    except Exception as e:
        print(f"Error: {str(e)}")
        return jsonify({"error": str(e)}), 500

@app.route("/static/<path:filename>")
def serve_static(filename):
    return send_from_directory(HIGHLIGHT_DIR, filename)

@app.route("/mock-erp", methods=["POST"])
def mock_erp_webhook():
    """Mock ERP endpoint to receive webhook notifications"""
    data = request.json
    print("\n=== WEBHOOK RECEIVED ===")
    print(json.dumps(data, indent=2))
    print("=========================\n")
    
    return jsonify({
        "status": "received",
        "timestamp": datetime.now().isoformat(),
        "message": "Webhook processed successfully"
    })

if __name__ == "__main__":
    app.run(debug=True, port=5000)

