import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DietaryType } from '@foodcourt/shared';

export function initDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS malls (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      pincode TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      floor_summary TEXT NOT NULL,
      open_hours TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      latitude REAL,
      longitude REAL
    );

    CREATE TABLE IF NOT EXISTS outlets (
      id TEXT PRIMARY KEY,
      mall_id TEXT NOT NULL REFERENCES malls(id),
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      slug TEXT NOT NULL,
      stall_code TEXT NOT NULL,
      tagline TEXT NOT NULL,
      cuisines_json TEXT NOT NULL,
      cuisine_subcategories_json TEXT NOT NULL DEFAULT '{}',
      rating REAL NOT NULL,
      review_count INTEGER NOT NULL,
      avg_prep_mins INTEGER NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 0,
      banner_color TEXT NOT NULL,
      emoji TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      outlet_id TEXT NOT NULL REFERENCES outlets(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      dietary_type TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      prep_mins INTEGER NOT NULL,
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      is_available INTEGER NOT NULL DEFAULT 1,
      image_url TEXT,
      ingredients_json TEXT NOT NULL DEFAULT '[]',
      allergens_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      mall_id TEXT NOT NULL REFERENCES malls(id),
      customer_id TEXT REFERENCES customers(id),
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      tax_cents INTEGER NOT NULL,
      platform_fee_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      payment_status TEXT NOT NULL,
      cart_snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outlet_orders (
      id TEXT PRIMARY KEY,
      parent_order_id TEXT NOT NULL REFERENCES orders(id),
      outlet_id TEXT NOT NULL REFERENCES outlets(id),
      pickup_token TEXT NOT NULL,
      status TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      estimated_prep_mins INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      outlet_order_id TEXT NOT NULL REFERENCES outlet_orders(id),
      menu_item_id TEXT NOT NULL REFERENCES menu_items(id),
      item_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      parent_order_id TEXT NOT NULL REFERENCES orders(id),
      provider TEXT NOT NULL,
      method TEXT NOT NULL,
      status TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      provider_ref TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS token_counters (
      outlet_id TEXT PRIMARY KEY REFERENCES outlets(id),
      next_seq INTEGER NOT NULL DEFAULT 101
    );

    CREATE TABLE IF NOT EXISTS vendor_applications (
      id TEXT PRIMARY KEY,
      outlet_name TEXT NOT NULL,
      outlet_address TEXT NOT NULL,
      pincode TEXT NOT NULL,
      city TEXT NOT NULL,
      mall_id TEXT REFERENCES malls(id),
      new_food_court_name TEXT,
      new_food_court_address TEXT,
      new_food_court_latitude REAL,
      new_food_court_longitude REAL,
      cuisines_json TEXT NOT NULL,
      cuisine_subcategories_json TEXT NOT NULL DEFAULT '{}',
      contact_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      login_id TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS vendor_accounts (
      login_id TEXT PRIMARY KEY COLLATE NOCASE,
      outlet_id TEXT NOT NULL UNIQUE REFERENCES outlets(id),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_type TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vendor_stream_tokens (
      token_hash TEXT PRIMARY KEY,
      outlet_id TEXT NOT NULL REFERENCES outlets(id),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      email TEXT COLLATE NOCASE UNIQUE,
      phone TEXT UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_otp_requests (
      id TEXT PRIMARY KEY,
      contact_type TEXT NOT NULL,
      contact_value TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      sent_at TEXT NOT NULL,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS customer_sessions (
      token_hash TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL REFERENCES customers(id),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customer_stream_tokens (
      token_hash TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      expires_at TEXT NOT NULL
    );
  `);

  ensureColumn(db, 'malls', 'pincode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'malls', 'address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'malls', 'latitude', 'REAL');
  ensureColumn(db, 'malls', 'longitude', 'REAL');
  ensureColumn(db, 'outlets', 'address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'outlets', 'cuisine_subcategories_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'vendor_applications', 'cuisine_subcategories_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'vendor_applications', 'new_food_court_latitude', 'REAL');
  ensureColumn(db, 'vendor_applications', 'new_food_court_longitude', 'REAL');
  ensureColumn(db, 'menu_items', 'image_url', 'TEXT');
  ensureColumn(db, 'menu_items', 'ingredients_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'menu_items', 'allergens_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, 'orders', 'customer_id', 'TEXT REFERENCES customers(id)');
  db.prepare(
    `UPDATE malls SET pincode = '560066', address = 'Level 3, Central Atrium'
     WHERE id = 'mall-orion' AND pincode = ''`,
  ).run();
  db.prepare(
    `UPDATE malls SET pincode = '400001', address = 'Level 4, Harbour Terrace'
     WHERE id = 'mall-skyline' AND pincode = ''`,
  ).run();
  db.prepare(
    `UPDATE malls SET latitude = 12.9698, longitude = 77.7500
     WHERE id = 'mall-orion' AND latitude IS NULL`,
  ).run();
  db.prepare(
    `UPDATE malls SET latitude = 18.9388, longitude = 72.8354
     WHERE id = 'mall-skyline' AND latitude IS NULL`,
  ).run();
  seedIfEmpty(db);
  return db;
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function seedIfEmpty(db: DatabaseSync) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM malls').get() as { count: number };
  if (row.count > 0) return;

  const insertMall = db.prepare(
    'INSERT INTO malls (id, name, city, pincode, address, floor_summary, open_hours, currency, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insertOutlet = db.prepare(
    `INSERT INTO outlets (
      id, mall_id, name, address, slug, stall_code, tagline, cuisines_json,
      rating, review_count, avg_prep_mins, is_open, banner_color, emoji
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertMenuItem = db.prepare(
    `INSERT INTO menu_items (
      id, outlet_id, name, description, category, cuisine,
      dietary_type, price_cents, prep_mins, is_bestseller, is_available
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertCounter = db.prepare(
    'INSERT INTO token_counters (outlet_id, next_seq) VALUES (?, 101)',
  );

  db.exec('BEGIN IMMEDIATE');
  try {
    // Malls
    insertMall.run(
      'mall-orion',
      'Orion Central Food Court',
      'Bengaluru',
      '560066',
      'Level 3, Central Atrium',
      'Level 3 · Central Atrium (18 Stalls)',
      '10:00 AM – 11:00 PM',
      'INR',
      12.9698,
      77.7500,
    );
    insertMall.run(
      'mall-skyline',
      'Skyline Galleria Dining Deck',
      'Mumbai',
      '400001',
      'Level 4, Harbour Terrace',
      'Level 4 · Harbour Terrace (12 Stalls)',
      '11:00 AM – 11:30 PM',
      'INR',
      18.9388,
      72.8354,
    );

    // Outlets for Orion Central Food Court
    const outlets: Array<{
      id: string;
      mallId: string;
      name: string;
      slug: string;
      stallCode: string;
      tagline: string;
      cuisines: string[];
      rating: number;
      reviewCount: number;
      avgPrepMins: number;
      isOpen: number;
      bannerColor: string;
      emoji: string;
      items: Array<{
        id: string;
        name: string;
        description: string;
        category: string;
        cuisine: string;
        dietary: DietaryType;
        priceCents: number;
        prepMins: number;
        bestseller?: boolean;
      }>;
    }> = [
      {
        id: 'out-spice-route',
        mallId: 'mall-orion',
        name: 'Spice Route Express',
        slug: 'spice-route',
        stallCode: 'FC-01',
        tagline: 'Charcoal tikkas, dum biryanis & flaky parathas',
        cuisines: ['North Indian', 'Biryani', 'Street Food'],
        rating: 4.7,
        reviewCount: 642,
        avgPrepMins: 12,
        isOpen: 0,
        bannerColor: '#EA580C',
        emoji: '🍛',
        items: [
          {
            id: 'item-sr-1',
            name: 'Smoked Paneer Tikka Bowl',
            description: 'Charred cottage cheese over saffron jeera rice & mint chutney',
            category: 'Rice Bowls',
            cuisine: 'North Indian',
            dietary: 'VEG',
            priceCents: 26900,
            prepMins: 10,
            bestseller: true,
          },
          {
            id: 'item-sr-2',
            name: 'Hyderabadi Chicken Dum Biryani',
            description: 'Slow-cooked basmati rice, spiced chicken, fried onions & mirchi ka salan',
            category: 'Biryani',
            cuisine: 'Biryani',
            dietary: 'NON_VEG',
            priceCents: 32900,
            prepMins: 12,
            bestseller: true,
          },
          {
            id: 'item-sr-3',
            name: 'Subz Nizami Biryani',
            description: 'Aromatic layered vegetable biryani served with burani raita',
            category: 'Biryani',
            cuisine: 'Biryani',
            dietary: 'VEG',
            priceCents: 25900,
            prepMins: 11,
          },
          {
            id: 'item-sr-4',
            name: 'Butter Chicken & Garlic Naan Combo',
            description: 'Velvety tomato makhani gravy with two crisp tandoori garlic naans',
            category: 'Combos',
            cuisine: 'North Indian',
            dietary: 'NON_VEG',
            priceCents: 34900,
            prepMins: 14,
          },
          {
            id: 'item-sr-5',
            name: 'Crispy Aloo Chaat Platter',
            description: 'Tamarind glaze, yogurt drizzle, pomegranate & crunchy sev',
            category: 'Small Plates',
            cuisine: 'Street Food',
            dietary: 'VEG',
            priceCents: 15900,
            prepMins: 7,
          },
        ],
      },
      {
        id: 'out-wok-republic',
        mallId: 'mall-orion',
        name: 'Wok Republic',
        slug: 'wok-republic',
        stallCode: 'FC-02',
        tagline: 'High-flame Asian bowls, dim sum & spicy ramen',
        cuisines: ['Asian', 'Chinese', 'Ramen'],
        rating: 4.6,
        reviewCount: 518,
        avgPrepMins: 10,
        isOpen: 0,
        bannerColor: '#DC2626',
        emoji: '🍜',
        items: [
          {
            id: 'item-wr-1',
            name: 'Spicy Miso Ramen',
            description: 'Rich chili-miso broth, springy wheat noodles, charred corn & nori',
            category: 'Ramen',
            cuisine: 'Ramen',
            dietary: 'VEGAN',
            priceCents: 29900,
            prepMins: 12,
            bestseller: true,
          },
          {
            id: 'item-wr-2',
            name: 'Kung Pao Chicken Bowl',
            description: 'Wok-tossed chicken, roasted peanuts, dried chilies & jasmine rice',
            category: 'Wok Bowls',
            cuisine: 'Chinese',
            dietary: 'NON_VEG',
            priceCents: 28900,
            prepMins: 10,
          },
          {
            id: 'item-wr-3',
            name: 'Crispy Chili Garlic Tofu',
            description: 'Golden tofu tossed in Schezwan peppercorn glaze with scallions',
            category: 'Starters',
            cuisine: 'Asian',
            dietary: 'VEGAN',
            priceCents: 22900,
            prepMins: 8,
          },
          {
            id: 'item-wr-4',
            name: 'Steamed Edamame & Truffle Dumplings',
            description: 'Six handmade crystal dumplings with roasted chili oil dip',
            category: 'Dim Sum',
            cuisine: 'Asian',
            dietary: 'VEG',
            priceCents: 24900,
            prepMins: 9,
            bestseller: true,
          },
          {
            id: 'item-wr-5',
            name: 'Pad Thai Street Noodles',
            description: 'Tamarind rice noodles, bean sprouts, crushed peanuts & lime',
            category: 'Noodles',
            cuisine: 'Asian',
            dietary: 'VEG',
            priceCents: 26900,
            prepMins: 10,
          },
        ],
      },
      {
        id: 'out-napoli-slice',
        mallId: 'mall-orion',
        name: 'Napoli Woodfire & Pasta',
        slug: 'napoli-woodfire',
        stallCode: 'FC-03',
        tagline: '72-hour sourdough Neapolitan pizzas & truffle pastas',
        cuisines: ['Italian', 'Pizza'],
        rating: 4.8,
        reviewCount: 790,
        avgPrepMins: 14,
        isOpen: 0,
        bannerColor: '#16A34A',
        emoji: '🍕',
        items: [
          {
            id: 'item-np-1',
            name: 'Burrata Margherita Pizza (10")',
            description: 'San Marzano tomato sauce, fresh basil, EVOO & creamy burrata',
            category: 'Woodfire Pizza',
            cuisine: 'Pizza',
            dietary: 'VEG',
            priceCents: 38900,
            prepMins: 14,
            bestseller: true,
          },
          {
            id: 'item-np-2',
            name: 'Smoked Pepperoni Hot Honey Pizza',
            description: 'Crispy chicken pepperoni, mozzarella & chili-infused wild honey',
            category: 'Woodfire Pizza',
            cuisine: 'Pizza',
            dietary: 'NON_VEG',
            priceCents: 42900,
            prepMins: 14,
            bestseller: true,
          },
          {
            id: 'item-np-3',
            name: 'Truffle Mushroom Penne Alfredo',
            description: 'Roasted cremini mushrooms, parmesan cream & black truffle oil',
            category: 'Pasta',
            cuisine: 'Italian',
            dietary: 'VEG',
            priceCents: 32900,
            prepMins: 12,
          },
          {
            id: 'item-np-4',
            name: 'Arrabbiata Garlic Bread',
            description: 'Four sourdough slices brushed with roasted garlic butter & herbs',
            category: 'Sides',
            cuisine: 'Italian',
            dietary: 'VEGAN',
            priceCents: 16900,
            prepMins: 7,
          },
        ],
      },
      {
        id: 'out-smash-craft',
        mallId: 'mall-orion',
        name: 'Smash & Craft Burgers',
        slug: 'smash-craft',
        stallCode: 'FC-04',
        tagline: 'Crispy-edge smash burgers, peri-peri fries & thick shakes',
        cuisines: ['Burgers', 'American', 'Beverages'],
        rating: 4.5,
        reviewCount: 430,
        avgPrepMins: 9,
        isOpen: 0,
        bannerColor: '#D97706',
        emoji: '🍔',
        items: [
          {
            id: 'item-sc-1',
            name: 'Double Crispy Chicken Smash Burger',
            description: 'Brioche bun, pickled jalapenos, cheddar melt & smoky chipotle mayo',
            category: 'Burgers',
            cuisine: 'Burgers',
            dietary: 'NON_VEG',
            priceCents: 27900,
            prepMins: 9,
            bestseller: true,
          },
          {
            id: 'item-sc-2',
            name: 'Truffle Portobello & Bean Smash',
            description: 'Char-grilled black bean & mushroom patty with caramelized onions',
            category: 'Burgers',
            cuisine: 'Burgers',
            dietary: 'VEGAN',
            priceCents: 24900,
            prepMins: 9,
          },
          {
            id: 'item-sc-3',
            name: 'Peri-Peri Loaded Crinkle Fries',
            description: 'Crispy crinkle fries dusted with peri-peri spice & cheese sauce',
            category: 'Sides',
            cuisine: 'American',
            dietary: 'VEG',
            priceCents: 14900,
            prepMins: 6,
          },
          {
            id: 'item-sc-4',
            name: 'Belgian Chocolate Malt Shake',
            description: 'Double dark cocoa blended with vanilla bean gelato',
            category: 'Shakes',
            cuisine: 'Beverages',
            dietary: 'VEG',
            priceCents: 17900,
            prepMins: 5,
          },
        ],
      },
      {
        id: 'out-green-bowl',
        mallId: 'mall-orion',
        name: 'Verdant Harvest Bowls',
        slug: 'verdant-harvest',
        stallCode: 'FC-05',
        tagline: 'Cold-pressed juices, protein salads & Mexican fiesta bowls',
        cuisines: ['Healthy', 'Mexican', 'Beverages'],
        rating: 4.7,
        reviewCount: 312,
        avgPrepMins: 8,
        isOpen: 0,
        bannerColor: '#0D9488',
        emoji: '🥗',
        items: [
          {
            id: 'item-vh-1',
            name: 'Chipotle Avocado Burrito Bowl',
            description: 'Cilantro lime rice, black beans, roasted corn, salsa & guacamole',
            category: 'Bowls',
            cuisine: 'Mexican',
            dietary: 'VEGAN',
            priceCents: 27900,
            prepMins: 8,
            bestseller: true,
          },
          {
            id: 'item-vh-2',
            name: 'Herb Grilled Chicken Quinoa Salad',
            description: 'Baby kale, charred zucchini, cherry tomatoes & lemon-tahini dressing',
            category: 'Salads',
            cuisine: 'Healthy',
            dietary: 'NON_VEG',
            priceCents: 29900,
            prepMins: 8,
          },
          {
            id: 'item-vh-3',
            name: 'Watermelon Mint Cold-Pressed Cooler',
            description: '100% cold-pressed watermelon, lime zest & fresh mint',
            category: 'Drinks',
            cuisine: 'Beverages',
            dietary: 'VEGAN',
            priceCents: 12900,
            prepMins: 4,
          },
        ],
      },
      {
        id: 'out-brew-gelato',
        mallId: 'mall-orion',
        name: 'Velvet Bean & Gelato',
        slug: 'velvet-bean',
        stallCode: 'FC-06',
        tagline: 'Artisanal gelato, Belgian waffles & specialty iced coffees',
        cuisines: ['Desserts', 'Beverages'],
        rating: 4.9,
        reviewCount: 890,
        avgPrepMins: 6,
        isOpen: 0,
        bannerColor: '#7C3AED',
        emoji: '🍨',
        items: [
          {
            id: 'item-vb-1',
            name: 'Lotus Biscoff Liege Waffle',
            description: 'Warm caramelized pearl-sugar waffle topped with Biscoff & vanilla gelato',
            category: 'Waffles',
            cuisine: 'Desserts',
            dietary: 'VEG',
            priceCents: 23900,
            prepMins: 7,
            bestseller: true,
          },
          {
            id: 'item-vb-2',
            name: 'Pistachio & Dark Chocolate Gelato Duo',
            description: 'Two slow-churned scoops in a crisp waffle cup',
            category: 'Gelato',
            cuisine: 'Desserts',
            dietary: 'VEG',
            priceCents: 19900,
            prepMins: 4,
          },
          {
            id: 'item-vb-3',
            name: 'Iced Vietnamese Salted Caramel Latte',
            description: 'Double-shot single-origin espresso over condensed milk & sea salt foam',
            category: 'Coffee',
            cuisine: 'Beverages',
            dietary: 'VEG',
            priceCents: 18900,
            prepMins: 5,
            bestseller: true,
          },
        ],
      },
      // Outlets for Skyline Galleria Dining Deck
      {
        id: 'out-bombay-taco',
        mallId: 'mall-skyline',
        name: 'Bombay Taco Co.',
        slug: 'bombay-taco',
        stallCode: 'SD-01',
        tagline: 'Desi-Mex tacos, loaded nachos & horchata',
        cuisines: ['Mexican', 'Street Food'],
        rating: 4.6,
        reviewCount: 280,
        avgPrepMins: 10,
        isOpen: 0,
        bannerColor: '#E11D48',
        emoji: '🌮',
        items: [
          {
            id: 'item-bt-1',
            name: 'Pulled Jackfruit Birria Tacos (3 pcs)',
            description: 'Crisp corn tortillas, spiced jackfruit & smoky consommé dip',
            category: 'Tacos',
            cuisine: 'Mexican',
            dietary: 'VEGAN',
            priceCents: 26900,
            prepMins: 10,
            bestseller: true,
          },
          {
            id: 'item-bt-2',
            name: 'Peri Chicken Quesadilla',
            description: 'Grilled flour tortilla stuffed with cheddar, peppers & chipotle crema',
            category: 'Quesadillas',
            cuisine: 'Mexican',
            dietary: 'NON_VEG',
            priceCents: 28900,
            prepMins: 9,
          },
        ],
      },
      {
        id: 'out-coastal-curry',
        mallId: 'mall-skyline',
        name: 'Malabar Coast Kitchen',
        slug: 'malabar-coast',
        stallCode: 'SD-02',
        tagline: 'Appams, ghee roast & coconut coastal curries',
        cuisines: ['South Indian', 'Biryani'],
        rating: 4.8,
        reviewCount: 410,
        avgPrepMins: 13,
        isOpen: 0,
        bannerColor: '#0284C7',
        emoji: '🥥',
        items: [
          {
            id: 'item-mc-1',
            name: 'Lacy Appam & Coconut Vegetable Stew',
            description: 'Two fermented rice hoppers with fragrant pepper-coconut milk stew',
            category: 'Mains',
            cuisine: 'South Indian',
            dietary: 'VEGAN',
            priceCents: 24900,
            prepMins: 11,
            bestseller: true,
          },
          {
            id: 'item-mc-2',
            name: 'Malabar Chicken Ghee Roast & Parotta',
            description: 'Roasted Kundapur spices, curry leaves & two flaky Malabar parottas',
            category: 'Mains',
            cuisine: 'South Indian',
            dietary: 'NON_VEG',
            priceCents: 33900,
            prepMins: 13,
          },
        ],
      },
    ];

    for (const o of outlets) {
      insertOutlet.run(
        o.id,
        o.mallId,
        o.name,
        '',
        o.slug,
        o.stallCode,
        o.tagline,
        JSON.stringify(o.cuisines),
        o.rating,
        o.reviewCount,
        o.avgPrepMins,
        o.isOpen,
        o.bannerColor,
        o.emoji,
      );
      insertCounter.run(o.id);
      for (const item of o.items) {
        insertMenuItem.run(
          item.id,
          o.id,
          item.name,
          item.description,
          item.category,
          item.cuisine,
          item.dietary,
          item.priceCents,
          item.prepMins,
          item.bestseller ? 1 : 0,
          1,
        );
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
