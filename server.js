const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./database');
const analyticsController = require('./analyticsController');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// API Routes
app.get('/api/analytics/overview', analyticsController.getOverview);
app.get('/api/analytics/sales', analyticsController.getSalesTrends);
app.get('/api/analytics/traffic', analyticsController.getTrafficBreakdown);
app.get('/api/analytics/pages', analyticsController.getTopPages);
app.get('/api/analytics/live', analyticsController.getLiveEvents);
app.post('/api/analytics/collect', analyticsController.collectEvent);
app.post('/api/analytics/simulate', analyticsController.simulateTraffic);

// Basic health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// Fallback to index.html for single page app router (if any)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Initialize database and start server
async function startServer() {
  try {
    await db.initDatabase();
    app.listen(PORT, () => {
      console.log(`===============================================`);
      console.log(`🚀 Analytics Dashboard Server running at:`);
      console.log(`   👉 http://localhost:${PORT}`);
      console.log(`===============================================`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
