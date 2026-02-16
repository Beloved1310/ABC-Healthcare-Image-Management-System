/**
 * Export Format Utilities
 * Provides CSV and PDF export functionality for financial reports
 */

/**
 * Format currency value
 * @param {number} value - Currency value
 * @returns {string} Formatted currency string
 */
function formatCurrency(value) {
  return `$${Number(value).toFixed(2)}`;
}

/**
 * Convert data to CSV format
 * @param {Array} data - Array of objects
 * @param {Array} headers - Column headers
 * @returns {string} CSV string
 */
function toCSV(data, headers = null) {
  if (!data || data.length === 0) {
    return '';
  }

  // Auto-detect headers if not provided
  if (!headers) {
    headers = Object.keys(data[0]);
  }

  // Escape CSV values
  const escapeCSV = (value) => {
    if (value === null || value === undefined) {
      return '';
    }
    const stringValue = String(value);
    if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }
    return stringValue;
  };

  // Build CSV
  const rows = [];
  
  // Header row
  rows.push(headers.map(h => escapeCSV(h)).join(','));

  // Data rows
  data.forEach(item => {
    const row = headers.map(header => {
      const value = item[header];
      return escapeCSV(value);
    });
    rows.push(row.join(','));
  });

  return rows.join('\n');
}

/**
 * Format financial report for CSV export
 * @param {Object} report - Financial report data
 * @returns {string} CSV string
 */
function formatFinancialReportCSV(report) {
  const rows = [];

  // Report header
  rows.push(`Financial Report - ${report.reportType || 'Summary'}`);
  rows.push(`Generated: ${new Date(report.generatedAt || Date.now()).toLocaleString()}`);
  rows.push('');

  // Summary section
  if (report.summary) {
    rows.push('Summary');
    rows.push(`Total Revenue,${formatCurrency(report.summary.totalRevenue || 0)}`);
    rows.push(`Paid Revenue,${formatCurrency(report.summary.paidRevenue || 0)}`);
    rows.push(`Pending Revenue,${formatCurrency(report.summary.pendingRevenue || 0)}`);
    rows.push(`Total Records,${report.summary.totalRecords || 0}`);
    rows.push('');
  }

  // Data section
  if (report.patients) {
    rows.push('By Patient');
    rows.push('Patient ID,Patient Name,Total,Paid,Pending,Record Count');
    report.patients.forEach(patient => {
      rows.push([
        patient.patientId || '',
        patient.patientName || '',
        formatCurrency(patient.totals?.total || 0),
        formatCurrency(patient.totals?.paid || 0),
        formatCurrency(patient.totals?.pending || 0),
        patient.recordCount || 0
      ].join(','));
    });
    rows.push('');
  }

  if (report.periods) {
    rows.push('By Time Period');
    rows.push('Period,Total,Paid,Pending,Record Count');
    report.periods.forEach(period => {
      rows.push([
        period.period || '',
        formatCurrency(period.totals?.total || 0),
        formatCurrency(period.totals?.paid || 0),
        formatCurrency(period.totals?.pending || 0),
        period.recordCount || 0
      ].join(','));
    });
    rows.push('');
  }

  if (report.diagnoses) {
    rows.push('By Diagnosis Type');
    rows.push('Diagnosis,Total,Paid,Pending,Patient Count,Record Count');
    report.diagnoses.forEach(diagnosis => {
      rows.push([
        diagnosis.diagnosis || '',
        formatCurrency(diagnosis.totals?.total || 0),
        formatCurrency(diagnosis.totals?.paid || 0),
        formatCurrency(diagnosis.totals?.pending || 0),
        diagnosis.patientCount || 0,
        diagnosis.recordCount || 0
      ].join(','));
    });
    rows.push('');
  }

  return rows.join('\n');
}

/**
 * Generate PDF content (returns HTML that can be converted to PDF)
 * @param {Object} report - Financial report data
 * @returns {string} HTML string
 */
function formatFinancialReportPDF(report) {
  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Financial Report - ${report.reportType || 'Summary'}</title>
  <style>
    body {
      font-family: Arial, sans-serif;
      margin: 20px;
      color: #333;
    }
    h1 {
      color: #2c3e50;
      border-bottom: 2px solid #3498db;
      padding-bottom: 10px;
    }
    h2 {
      color: #34495e;
      margin-top: 30px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 20px 0;
    }
    th, td {
      border: 1px solid #ddd;
      padding: 12px;
      text-align: left;
    }
    th {
      background-color: #3498db;
      color: white;
      font-weight: bold;
    }
    tr:nth-child(even) {
      background-color: #f2f2f2;
    }
    .summary {
      background-color: #ecf0f1;
      padding: 15px;
      border-radius: 5px;
      margin: 20px 0;
    }
    .summary-item {
      margin: 10px 0;
      font-size: 16px;
    }
    .summary-label {
      font-weight: bold;
      display: inline-block;
      width: 200px;
    }
    .footer {
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid #ddd;
      color: #7f8c8d;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <h1>Financial Report</h1>
  <p><strong>Report Type:</strong> ${report.reportType || 'Summary'}</p>
  <p><strong>Generated:</strong> ${new Date(report.generatedAt || Date.now()).toLocaleString()}</p>

  ${report.summary ? `
    <div class="summary">
      <h2>Summary</h2>
      <div class="summary-item">
        <span class="summary-label">Total Revenue:</span>
        <span>${formatCurrency(report.summary.totalRevenue || 0)}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">Paid Revenue:</span>
        <span>${formatCurrency(report.summary.paidRevenue || 0)}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">Pending Revenue:</span>
        <span>${formatCurrency(report.summary.pendingRevenue || 0)}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">Total Records:</span>
        <span>${report.summary.totalRecords || 0}</span>
      </div>
    </div>
  ` : ''}

  ${report.patients ? `
    <h2>By Patient</h2>
    <table>
      <thead>
        <tr>
          <th>Patient ID</th>
          <th>Patient Name</th>
          <th>Total</th>
          <th>Paid</th>
          <th>Pending</th>
          <th>Record Count</th>
        </tr>
      </thead>
      <tbody>
        ${report.patients.map(patient => `
          <tr>
            <td>${patient.patientId || ''}</td>
            <td>${patient.patientName || ''}</td>
            <td>${formatCurrency(patient.totals?.total || 0)}</td>
            <td>${formatCurrency(patient.totals?.paid || 0)}</td>
            <td>${formatCurrency(patient.totals?.pending || 0)}</td>
            <td>${patient.recordCount || 0}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : ''}

  ${report.periods ? `
    <h2>By Time Period</h2>
    <table>
      <thead>
        <tr>
          <th>Period</th>
          <th>Total</th>
          <th>Paid</th>
          <th>Pending</th>
          <th>Record Count</th>
        </tr>
      </thead>
      <tbody>
        ${report.periods.map(period => `
          <tr>
            <td>${period.period || ''}</td>
            <td>${formatCurrency(period.totals?.total || 0)}</td>
            <td>${formatCurrency(period.totals?.paid || 0)}</td>
            <td>${formatCurrency(period.totals?.pending || 0)}</td>
            <td>${period.recordCount || 0}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : ''}

  ${report.diagnoses ? `
    <h2>By Diagnosis Type</h2>
    <table>
      <thead>
        <tr>
          <th>Diagnosis</th>
          <th>Total</th>
          <th>Paid</th>
          <th>Pending</th>
          <th>Patient Count</th>
          <th>Record Count</th>
        </tr>
      </thead>
      <tbody>
        ${report.diagnoses.map(diagnosis => `
          <tr>
            <td>${diagnosis.diagnosis || ''}</td>
            <td>${formatCurrency(diagnosis.totals?.total || 0)}</td>
            <td>${formatCurrency(diagnosis.totals?.paid || 0)}</td>
            <td>${formatCurrency(diagnosis.totals?.pending || 0)}</td>
            <td>${diagnosis.patientCount || 0}</td>
            <td>${diagnosis.recordCount || 0}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : ''}

  <div class="footer">
    <p>Generated by ABC Healthcare IMS Financial Service</p>
    <p>Report generated on ${new Date(report.generatedAt || Date.now()).toLocaleString()}</p>
  </div>
</body>
</html>
  `;

  return html.trim();
}

module.exports = {
  toCSV,
  formatFinancialReportCSV,
  formatFinancialReportPDF,
  formatCurrency
};

