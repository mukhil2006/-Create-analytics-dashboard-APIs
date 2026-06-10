const db = require('./database');

// GET /api/analytics/overview
async function getOverview(req, res) {
  try {
    const timeframeDays = parseInt(req.query.days) || 30;
    const timeframeDate = new Date(Date.now() - timeframeDays * 24 * 60 * 60 * 1000).toISOString();
    
    // Active users in the last 15 minutes
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const activeSessionsQuery = `
      SELECT COUNT(DISTINCT id) as count 
      FROM user_sessions 
      WHERE (session_end >= ? OR session_end IS NULL) AND session_start >= ?
    `;
    const activeUsersResult = await db.get(activeSessionsQuery, [fifteenMinsAgo, fifteenMinsAgo]);

    // Total unique users in timeframe
    const uniqueUsersQuery = `
      SELECT COUNT(DISTINCT COALESCE(user_id, id)) as count 
      FROM user_sessions 
      WHERE session_start >= ?
    `;
    const uniqueUsersResult = await db.get(uniqueUsersQuery, [timeframeDate]);

    // Total revenue in timeframe
    const revenueQuery = `
      SELECT SUM(total_amount) as total, COUNT(*) as count
      FROM transactions 
      WHERE created_at >= ?
    `;
    const revenueResult = await db.get(revenueQuery, [timeframeDate]);
    const totalRevenue = revenueResult.total || 0;
    const totalTransactions = revenueResult.count || 0;

    // Total sessions in timeframe
    const sessionsQuery = `
      SELECT COUNT(*) as count 
      FROM user_sessions 
      WHERE session_start >= ?
    `;
    const sessionsResult = await db.get(sessionsQuery, [timeframeDate]);
    const totalSessions = sessionsResult.count || 1;

    // Conversion rate
    const conversionRate = totalTransactions / totalSessions;

    // Average Order Value
    const averageOrderValue = totalTransactions > 0 ? totalRevenue / totalTransactions : 0;

    // Average session duration (in seconds)
    const durationQuery = `
      SELECT AVG(strftime('%s', session_end) - strftime('%s', session_start)) as avg_duration 
      FROM user_sessions 
      WHERE session_end IS NOT NULL AND session_start >= ?
    `;
    const durationResult = await db.get(durationQuery, [timeframeDate]);
    const avgSessionDuration = durationResult.avg_duration || 0;

    res.json({
      success: true,
      data: {
        activeUsers: activeUsersResult.count,
        uniqueUsers: uniqueUsersResult.count,
        totalRevenue: parseFloat(totalRevenue.toFixed(2)),
        totalTransactions,
        totalSessions,
        conversionRate: parseFloat((conversionRate * 100).toFixed(2)),
        averageOrderValue: parseFloat(averageOrderValue.toFixed(2)),
        avgSessionDuration: Math.round(avgSessionDuration)
      }
    });
  } catch (error) {
    console.error('Error fetching overview metrics:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// GET /api/analytics/sales
async function getSalesTrends(req, res) {
  try {
    const timeframeDays = parseInt(req.query.days) || 30;
    const timeframeDate = new Date(Date.now() - timeframeDays * 24 * 60 * 60 * 1000).toISOString();

    const query = `
      SELECT date(created_at) as date, SUM(total_amount) as revenue, COUNT(*) as sales_count
      FROM transactions
      WHERE created_at >= ?
      GROUP BY date
      ORDER BY date ASC
    `;
    const trends = await db.all(query, [timeframeDate]);
    
    res.json({
      success: true,
      data: trends.map(t => ({
        date: t.date,
        revenue: parseFloat(t.revenue.toFixed(2)),
        salesCount: t.sales_count
      }))
    });
  } catch (error) {
    console.error('Error fetching sales trends:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// GET /api/analytics/traffic
async function getTrafficBreakdown(req, res) {
  try {
    const timeframeDays = parseInt(req.query.days) || 30;
    const timeframeDate = new Date(Date.now() - timeframeDays * 24 * 60 * 60 * 1000).toISOString();

    const referrers = await db.all(`
      SELECT referrer, COUNT(*) as count
      FROM user_sessions
      WHERE session_start >= ? AND referrer IS NOT NULL AND referrer != ''
      GROUP BY referrer
      ORDER BY count DESC
    `, [timeframeDate]);

    const devices = await db.all(`
      SELECT device, COUNT(*) as count
      FROM user_sessions
      WHERE session_start >= ? AND device IS NOT NULL AND device != ''
      GROUP BY device
      ORDER BY count DESC
    `, [timeframeDate]);

    const browsers = await db.all(`
      SELECT browser, COUNT(*) as count
      FROM user_sessions
      WHERE session_start >= ? AND browser IS NOT NULL AND browser != ''
      GROUP BY browser
      ORDER BY count DESC
    `, [timeframeDate]);

    const os = await db.all(`
      SELECT os, COUNT(*) as count
      FROM user_sessions
      WHERE session_start >= ? AND os IS NOT NULL AND os != ''
      GROUP BY os
      ORDER BY count DESC
    `, [timeframeDate]);

    res.json({
      success: true,
      data: {
        referrers,
        devices,
        browsers,
        os
      }
    });
  } catch (error) {
    console.error('Error fetching traffic breakdown:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// GET /api/analytics/pages
async function getTopPages(req, res) {
  try {
    const timeframeDays = parseInt(req.query.days) || 30;
    const timeframeDate = new Date(Date.now() - timeframeDays * 24 * 60 * 60 * 1000).toISOString();

    const query = `
      SELECT url, COUNT(*) as views, AVG(duration_ms) / 1000.0 as avg_duration_sec
      FROM page_views
      WHERE created_at >= ?
      GROUP BY url
      ORDER BY views DESC
    `;
    const pages = await db.all(query, [timeframeDate]);

    res.json({
      success: true,
      data: pages.map(p => ({
        url: p.url,
        views: p.views,
        avgDurationSec: parseFloat(p.avg_duration_sec.toFixed(1))
      }))
    });
  } catch (error) {
    console.error('Error fetching top pages:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// GET /api/analytics/live
async function getLiveEvents(req, res) {
  try {
    const query = `
      SELECT 'page_view' as type, url as name, NULL as details, created_at, session_id
      FROM page_views
      UNION ALL
      SELECT 'custom_event' as type, event_name as name, event_data_json as details, created_at, session_id
      FROM events
      UNION ALL
      SELECT 'transaction' as type, 'Purchase' as name, JSON_OBJECT('amount', total_amount, 'method', payment_method) as details, created_at, session_id
      FROM transactions
      ORDER BY created_at DESC
      LIMIT 50
    `;
    const events = await db.all(query);

    res.json({
      success: true,
      data: events.map(e => ({
        type: e.type,
        name: e.name,
        details: e.details ? JSON.parse(e.details) : null,
        createdAt: e.created_at,
        sessionId: e.session_id
      }))
    });
  } catch (error) {
    console.error('Error fetching live events:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// POST /api/analytics/collect
async function collectEvent(req, res) {
  try {
    const { type, sessionId, userId, data, createdAt } = req.body;
    const time = createdAt || new Date().toISOString();

    if (!sessionId) {
      return res.status(400).json({ success: false, error: 'sessionId is required' });
    }

    if (type === 'session_start') {
      const { ipAddress, device, browser, os, referrer } = data || {};
      await db.run(`
        INSERT INTO user_sessions (id, user_id, session_start, session_end, ip_address, device, browser, os, referrer)
        VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)
      `, [sessionId, userId || null, time, ipAddress || null, device || 'Desktop', browser || 'Unknown', os || 'Unknown', referrer || 'Direct']);
      
    } else if (type === 'session_end') {
      await db.run(`
        UPDATE user_sessions
        SET session_end = ?
        WHERE id = ?
      `, [time, sessionId]);

    } else if (type === 'page_view') {
      const { url, durationMs } = data || {};
      if (!url) return res.status(400).json({ success: false, error: 'url is required for page_view' });
      await db.run(`
        INSERT INTO page_views (session_id, url, duration_ms, created_at)
        VALUES (?, ?, ?, ?)
      `, [sessionId, url, durationMs || 0, time]);

    } else if (type === 'custom_event') {
      const { eventName, eventData } = data || {};
      if (!eventName) return res.status(400).json({ success: false, error: 'eventName is required' });
      await db.run(`
        INSERT INTO events (session_id, event_name, event_data_json, created_at)
        VALUES (?, ?, ?, ?)
      `, [sessionId, eventName, eventData ? JSON.stringify(eventData) : null, time]);

    } else if (type === 'transaction') {
      const { transactionId, totalAmount, paymentMethod, itemsCount } = data || {};
      if (!transactionId || totalAmount === undefined) {
        return res.status(400).json({ success: false, error: 'transactionId and totalAmount are required' });
      }
      await db.run(`
        INSERT INTO transactions (id, session_id, user_id, total_amount, payment_method, items_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [transactionId, sessionId, userId || null, parseFloat(totalAmount), paymentMethod || 'Stripe', itemsCount || 1, time]);

      // Also record standard event
      await db.run(`
        INSERT INTO events (session_id, event_name, event_data_json, created_at)
        VALUES (?, ?, ?, ?)
      `, [sessionId, 'checkout_completed', JSON.stringify({ transaction_id: transactionId, amount: parseFloat(totalAmount) }), time]);

    } else {
      return res.status(400).json({ success: false, error: `Invalid event type: ${type}` });
    }

    res.json({ success: true, message: 'Event logged successfully' });
  } catch (error) {
    console.error('Error collecting event:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

// POST /api/analytics/simulate
async function simulateTraffic(req, res) {
  try {
    const devices = ['Desktop', 'Mobile', 'Tablet'];
    const browsers = ['Chrome', 'Safari', 'Firefox', 'Edge'];
    const osMap = {
      'Desktop': ['Windows', 'macOS', 'Linux'],
      'Mobile': ['iOS', 'Android'],
      'Tablet': ['iOS', 'Android']
    };
    const referrers = ['Google', 'Direct', 'Twitter', 'GitHub', 'LinkedIn', 'Newsletter'];
    const pages = ['/', '/products', '/pricing', '/docs', '/blog', '/checkout'];

    const sessionId = `sess_sim_${Math.random().toString(36).substr(2, 9)}`;
    const device = devices[Math.floor(Math.random() * devices.length)];
    const browser = browsers[Math.floor(Math.random() * browsers.length)];
    const os = osMap[device][Math.floor(Math.random() * osMap[device].length)];
    const referrer = referrers[Math.floor(Math.random() * referrers.length)];
    const time = new Date().toISOString();

    // 1. Start session
    await db.run(`
      INSERT INTO user_sessions (id, user_id, session_start, session_end, ip_address, device, browser, os, referrer)
      VALUES (?, NULL, ?, NULL, ?, ?, ?, ?, ?)
    `, [sessionId, time, `127.0.0.1`, device, browser, os, referrer]);

    // 2. Add 1-3 page views
    const viewCount = Math.floor(Math.random() * 3) + 1;
    let currTime = new Date();
    for (let i = 0; i < viewCount; i++) {
      const url = pages[Math.floor(Math.random() * pages.length)];
      const dur = Math.floor(Math.random() * 45000) + 5000; // 5-50s
      currTime = new Date(currTime.getTime() - dur);
      await db.run(`
        INSERT INTO page_views (session_id, url, duration_ms, created_at)
        VALUES (?, ?, ?, ?)
      `, [sessionId, url, dur, currTime.toISOString()]);
    }

    // 3. 40% chance of custom event
    let transactionSimulated = false;
    if (Math.random() < 0.4) {
      const eventName = ['click_signup', 'add_to_cart', 'newsletter_subscribe'][Math.floor(Math.random() * 3)];
      await db.run(`
        INSERT INTO events (session_id, event_name, event_data_json, created_at)
        VALUES (?, ?, ?, ?)
      `, [sessionId, eventName, JSON.stringify({ source: 'simulation' }), new Date().toISOString()]);

      // 4. If they added to cart, 50% chance of purchase
      if (eventName === 'add_to_cart' && Math.random() < 0.5) {
        const txId = `tx_sim_${Math.random().toString(36).substr(2, 9)}`;
        const amount = parseFloat((Math.random() * 99 + 10).toFixed(2));
        const payment = ['Stripe', 'PayPal', 'ApplePay'][Math.floor(Math.random() * 3)];
        
        await db.run(`
          INSERT INTO transactions (id, session_id, user_id, total_amount, payment_method, items_count, created_at)
          VALUES (?, ?, NULL, ?, ?, 1, ?)
        `, [txId, sessionId, amount, payment, new Date().toISOString()]);

        await db.run(`
          INSERT INTO events (session_id, event_name, event_data_json, created_at)
          VALUES (?, ?, ?, ?)
        `, [sessionId, 'checkout_completed', JSON.stringify({ transaction_id: txId, amount }), new Date().toISOString()]);
        
        transactionSimulated = true;
      }
    }

    res.json({
      success: true,
      message: 'Simulated traffic generated successfully',
      data: {
        sessionId,
        device,
        browser,
        referrer,
        transaction: transactionSimulated
      }
    });
  } catch (error) {
    console.error('Error generating simulated traffic:', error);
    res.status(500).json({ success: false, error: error.message });
  }
}

module.exports = {
  getOverview,
  getSalesTrends,
  getTrafficBreakdown,
  getTopPages,
  getLiveEvents,
  collectEvent,
  simulateTraffic
};
