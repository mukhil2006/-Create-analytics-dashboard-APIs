const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.resolve(__dirname, 'analytics.db');
const db = new sqlite3.Database(dbPath);

// Helper to run query returning a promise
const run = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

// Helper to get all rows
const all = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

// Helper to get single row
const get = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

// Initialize schema and seed data if needed
async function initDatabase() {
  console.log('Initializing SQLite database...');

  // Create tables
  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      name TEXT,
      role TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      session_start DATETIME NOT NULL,
      session_end DATETIME,
      ip_address TEXT,
      device TEXT,
      browser TEXT,
      os TEXT,
      referrer TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS page_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      url TEXT NOT NULL,
      duration_ms INTEGER,
      created_at DATETIME NOT NULL,
      FOREIGN KEY(session_id) REFERENCES user_sessions(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      event_name TEXT NOT NULL,
      event_data_json TEXT,
      created_at DATETIME NOT NULL,
      FOREIGN KEY(session_id) REFERENCES user_sessions(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id TEXT,
      total_amount REAL NOT NULL,
      payment_method TEXT,
      items_count INTEGER,
      created_at DATETIME NOT NULL,
      FOREIGN KEY(session_id) REFERENCES user_sessions(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    )
  `);

  // Check if we need to seed
  const userCount = await get('SELECT COUNT(*) as count FROM users');
  if (userCount.count === 0) {
    await seedMockData();
  } else {
    console.log('Database already has data. Seeding skipped.');
  }
}

// Generate random mock historical data
async function seedMockData() {
  console.log('Database is empty. Seeding mock analytics data for the last 30 days...');

  // Start Transaction to seed 1000s of rows in <50ms
  await run('BEGIN TRANSACTION');

  try {
    // 1. Create Mock Users
    const userRoles = ['customer', 'admin', 'customer', 'customer', 'customer'];
    const firstNames = ['James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda', 'William', 'Elizabeth', 'David', 'Barbara', 'Richard', 'Susan', 'Joseph', 'Jessica', 'Thomas', 'Sarah', 'Charles', 'Karen'];
    const lastNames = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore', 'Jackson', 'Martin'];
    
    const users = [];
    for (let i = 0; i < 80; i++) {
      const id = `usr_${Math.random().toString(36).substr(2, 9)}`;
      const fname = firstNames[Math.floor(Math.random() * firstNames.length)];
      const lname = lastNames[Math.floor(Math.random() * lastNames.length)];
      const name = `${fname} ${lname}`;
      const email = `${fname.toLowerCase()}.${lname.toLowerCase()}${i}@example.com`;
      const role = userRoles[Math.floor(Math.random() * userRoles.length)];
      // Random created date in last 30 days
      const createdDaysAgo = Math.floor(Math.random() * 30);
      const createdAt = new Date(Date.now() - createdDaysAgo * 24 * 60 * 60 * 1000).toISOString();
      
      users.push({ id, email, name, role, createdAt });
    }

    // Insert users
    const insertUserStmt = `INSERT INTO users (id, email, name, role, created_at) VALUES (?, ?, ?, ?, ?)`;
    for (const u of users) {
      await run(insertUserStmt, [u.id, u.email, u.name, u.role, u.createdAt]);
    }
    console.log(`Seeded ${users.length} users.`);

    // 2. Generate Sessions, Page Views, Events, Transactions
    const devices = ['Desktop', 'Desktop', 'Mobile', 'Mobile', 'Mobile', 'Tablet'];
    const browsers = ['Chrome', 'Chrome', 'Safari', 'Firefox', 'Edge'];
    const operatingSystems = {
      'Desktop': ['Windows', 'macOS', 'Linux'],
      'Mobile': ['iOS', 'Android'],
      'Tablet': ['iOS', 'Android']
    };
    const referrers = ['Google', 'Direct', 'Twitter', 'GitHub', 'LinkedIn', 'YouTube', 'Newsletter'];
    const pages = ['/', '/products', '/pricing', '/docs', '/blog', '/checkout'];

    let totalSessions = 0;
    let totalPageViews = 0;
    let totalEvents = 0;
    let totalTransactions = 0;

    const now = new Date();
    
    // Seed day by day
    for (let daysAgo = 30; daysAgo >= 0; daysAgo--) {
      const currentDate = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
      const dayOfWeek = currentDate.getDay(); // 0 = Sunday, 6 = Saturday
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      // Traffic is lower on weekends
      const sessionCount = isWeekend ? Math.floor(Math.random() * 15) + 10 : Math.floor(Math.random() * 30) + 25;

      for (let s = 0; s < sessionCount; s++) {
        const sessionId = `sess_${Math.random().toString(36).substr(2, 9)}`;
        
        // 30% chance session belongs to a registered user
        let userId = null;
        if (Math.random() < 0.3) {
          const randomUser = users[Math.floor(Math.random() * users.length)];
          userId = randomUser.id;
        }

        // Generate random hour for the session
        const hour = Math.floor(Math.random() * 24);
        const minute = Math.floor(Math.random() * 60);
        const sessionStart = new Date(currentDate);
        sessionStart.setHours(hour, minute, 0, 0);

        const device = devices[Math.floor(Math.random() * devices.length)];
        const browser = browsers[Math.floor(Math.random() * browsers.length)];
        const osList = operatingSystems[device];
        const os = osList[Math.floor(Math.random() * osList.length)];
        const referrer = referrers[Math.floor(Math.random() * referrers.length)];
        const ip = `192.168.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;

        // Calculate session duration and end time
        const pageCount = Math.floor(Math.random() * 6) + 1; // 1 to 6 page views
        let sessionDurationMs = 0;
        const pageViewRecords = [];

        let currentViewTime = new Date(sessionStart);

        for (let p = 0; p < pageCount; p++) {
          // Select page path. Earlier page views are more likely to be home or products, later are pricing/checkout
          let pageUrl = pages[0];
          if (p === 1) pageUrl = pages[Math.floor(Math.random() * 3) + 1]; // products, pricing, docs
          else if (p > 1) pageUrl = pages[Math.floor(Math.random() * pages.length)];

          const duration = Math.floor(Math.random() * 120000) + 5000; // 5s to 125s
          sessionDurationMs += duration;

          pageViewRecords.push({
            sessionId,
            url: pageUrl,
            durationMs: duration,
            createdAt: currentViewTime.toISOString()
          });

          // Add duration + some reading lag to time
          currentViewTime = new Date(currentViewTime.getTime() + duration + Math.floor(Math.random() * 5000));
        }

        const sessionEnd = new Date(sessionStart.getTime() + sessionDurationMs);

        // Save user session
        await run(`
          INSERT INTO user_sessions (id, user_id, session_start, session_end, ip_address, device, browser, os, referrer)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [sessionId, userId, sessionStart.toISOString(), sessionEnd.toISOString(), ip, device, browser, os, referrer]);
        totalSessions++;

        // Save page views
        for (const pv of pageViewRecords) {
          await run(`
            INSERT INTO page_views (session_id, url, duration_ms, created_at)
            VALUES (?, ?, ?, ?)
          `, [pv.sessionId, pv.url, pv.durationMs, pv.createdAt]);
          totalPageViews++;
        }

        // Generate events based on depth of session
        if (pageCount >= 2) {
          // user browsed, maybe triggered some custom actions
          const eventDate = new Date(sessionStart.getTime() + Math.floor(sessionDurationMs / 2));
          await run(`
            INSERT INTO events (session_id, event_name, event_data_json, created_at)
            VALUES (?, ?, ?, ?)
          `, [sessionId, 'view_features', JSON.stringify({ device }), eventDate.toISOString()]);
          totalEvents++;

          if (pageCount >= 4 && Math.random() < 0.6) {
            // high engagement: added item to cart
            const addCartDate = new Date(sessionStart.getTime() + Math.floor(sessionDurationMs * 0.7));
            await run(`
              INSERT INTO events (session_id, event_name, event_data_json, created_at)
              VALUES (?, ?, ?, ?)
            `, [sessionId, 'add_to_cart', JSON.stringify({ item_id: `prod_${Math.floor(Math.random() * 10)}`, price: 49.99 }), addCartDate.toISOString()]);
            totalEvents++;

            if (Math.random() < 0.5) {
              // started checkout
              const startCheckDate = new Date(sessionStart.getTime() + Math.floor(sessionDurationMs * 0.85));
              await run(`
                INSERT INTO events (session_id, event_name, event_data_json, created_at)
                VALUES (?, ?, ?, ?)
              `, [sessionId, 'checkout_started', JSON.stringify({ items_count: 1 }), startCheckDate.toISOString()]);
              totalEvents++;

              // 60% conversion rate from checkout start to purchase
              if (Math.random() < 0.6) {
                const compCheckDate = new Date(sessionStart.getTime() + Math.floor(sessionDurationMs * 0.95));
                const txId = `tx_${Math.random().toString(36).substr(2, 9)}`;
                const amount = parseFloat((Math.random() * 149 + 19).toFixed(2)); // $19 to $168
                const paymentMethod = ['Stripe', 'Stripe', 'PayPal', 'ApplePay'][Math.floor(Math.random() * 4)];
                const itemsCount = Math.floor(Math.random() * 3) + 1;

                // Insert transaction
                await run(`
                  INSERT INTO transactions (id, session_id, user_id, total_amount, payment_method, items_count, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?)
                `, [txId, sessionId, userId, amount, paymentMethod, itemsCount, compCheckDate.toISOString()]);
                totalTransactions++;

                // Trigger checkout completed custom event
                await run(`
                  INSERT INTO events (session_id, event_name, event_data_json, created_at)
                  VALUES (?, ?, ?, ?)
                `, [sessionId, 'checkout_completed', JSON.stringify({ transaction_id: txId, amount }), compCheckDate.toISOString()]);
                totalEvents++;
              }
            }
          }
        }
      }
    }

    await run('COMMIT');
    console.log(`Seeding finished!`);
    console.log(`Inserted: ${totalSessions} sessions, ${totalPageViews} page views, ${totalEvents} events, and ${totalTransactions} transactions.`);
  } catch (error) {
    await run('ROLLBACK');
    console.error('Seeding failed, transaction rolled back:', error);
    throw error;
  }
}

module.exports = {
  initDatabase,
  run,
  all,
  get
};
