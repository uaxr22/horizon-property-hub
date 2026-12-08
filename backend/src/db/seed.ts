import { pool } from '../db';

/** Inserts realistic UK demo data so the app is usable immediately. Runs once on first start. */
export async function seedDemoData() {
  const c = await pool.connect();
  const ins = async (sql: string, params: unknown[]) => (await c.query(sql, params)).rows[0]?.id as number;
  try {
    await c.query('BEGIN');

    // Chart of accounts (overwritten by Business Central sync once connected)
    const coa: [string, string, string][] = [
      ['10100', 'Checking Account', 'Assets'],
      ['13100', 'Tenant Receivables', 'Assets'],
      ['22100', 'Tenant Deposits Held', 'Liabilities'],
      ['40100', 'Rental Income', 'Income'],
      ['40200', 'Service Charge Income', 'Income'],
      ['60100', 'Repairs & Maintenance', 'Expense'],
      ['60200', 'Utilities', 'Expense'],
      ['60300', 'Insurance Premiums', 'Expense'],
      ['60400', 'Cleaning & Security', 'Expense'],
    ];
    for (const [n, name, cat] of coa) await c.query('INSERT INTO gl_accounts (number,name,category) VALUES ($1,$2,$3)', [n, name, cat]);
    await c.query(`INSERT INTO bank_accounts (number,name,bank_name,iban,currency,balance) VALUES
      ('BANK-01','Operating Account','Barclays','GB29NWBK60161331926819','GBP',245300),
      ('BANK-02','Tenant Deposit Account','Lloyds','GB82WEST12345698765432','GBP',86500)`);

    const land1 = await ins(`INSERT INTO lands (name,title_number,address,area_hectares,tenure,acquisition_date,value) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, ['Riverside Plot', 'LN123456', 'Thames Street, London', 1.2, 'Freehold', '2015-04-01', 18500000]);
    const land2 = await ins(`INSERT INTO lands (name,title_number,address,area_hectares,tenure,acquisition_date,value) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, ['Northgate Estate', 'MAN98765', 'Northgate, Manchester', 2.4, 'Leasehold', '2018-09-15', 9200000]);

    const b1 = await ins(`INSERT INTO buildings (land_id,name,address,city,postcode,building_type,floors,year_built,gross_area_sqm) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [land1, 'Riverside House', '1 Thames Street', 'London', 'EC4V 3AA', 'Office', 8, 2009, 12400]);
    const b2 = await ins(`INSERT INTO buildings (land_id,name,address,city,postcode,building_type,floors,year_built,gross_area_sqm) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [land2, 'Northgate Retail Park', '20 Northgate', 'Manchester', 'M4 1BT', 'Retail', 2, 2014, 8600]);
    const b3 = await ins(`INSERT INTO buildings (land_id,name,address,city,postcode,building_type,floors,year_built,gross_area_sqm) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [land2, 'Northgate Logistics Hub', '40 Northgate', 'Manchester', 'M4 1BX', 'Industrial', 1, 2019, 15200]);

    const units: number[] = [];
    const unitRows: [number, string, string, number, string, string, number][] = [
      [b1, 'RH-G01', 'Ground', 650, 'Retail', 'Let', 145000],
      [b1, 'RH-101', '1', 1400, 'Office', 'Let', 520000],
      [b1, 'RH-201', '2', 1400, 'Office', 'Let', 520000],
      [b1, 'RH-301', '3', 1400, 'Office', 'Vacant', 530000],
      [b1, 'RH-401', '4', 1400, 'Office', 'Under Offer', 540000],
      [b2, 'NG-U1', 'Ground', 1800, 'Retail', 'Let', 210000],
      [b2, 'NG-U2', 'Ground', 1200, 'Retail', 'Let', 150000],
      [b2, 'NG-U3', 'Ground', 900, 'Retail', 'Vacant', 115000],
      [b3, 'NLH-A', 'Ground', 7600, 'Industrial', 'Let', 610000],
      [b3, 'NLH-B', 'Ground', 7600, 'Industrial', 'Let', 600000],
    ];
    for (const u of unitRows) units.push(await ins('INSERT INTO units (building_id,unit_code,floor,area_sqm,use_type,status,market_rent) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', u));

    const acc: number[] = [];
    const accounts: [string, string, string, string, string, string][] = [
      ['Contoso Legal LLP', 'CUST-1001', 'Legal Services', 'accounts@contosolegal.co.uk', 'London', 'EC4V 3AA'],
      ['Fabrikam Consulting Ltd', 'CUST-1002', 'Consulting', 'finance@fabrikam.co.uk', 'London', 'EC4V 3AA'],
      ['Adatum Coffee Co', 'CUST-1003', 'Hospitality', 'hello@adatumcoffee.co.uk', 'London', 'EC4V 3AA'],
      ['Northwind Outdoor', 'CUST-1004', 'Retail', 'property@northwind.co.uk', 'Manchester', 'M4 1BT'],
      ['Tailspin Toys', 'CUST-1005', 'Retail', 'estates@tailspin.co.uk', 'Manchester', 'M4 1BT'],
      ['Wide World Logistics', 'CUST-1006', 'Logistics', 'facilities@wwlogistics.co.uk', 'Manchester', 'M4 1BX'],
      ['Litware Distribution', 'CUST-1007', 'Logistics', 'ops@litware.co.uk', 'Manchester', 'M4 1BX'],
      ['Woodgrove Bank', 'CUST-1008', 'Financial Services', 'corporate.re@woodgrove.co.uk', 'London', 'EC2N 1AR'],
    ];
    for (const [name, num, ind, email, city, pc] of accounts) {
      acc.push(await ins('INSERT INTO crm_accounts (name,account_number,industry,email,phone,city,postcode,address_line1,country) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', [name, num, ind, email, '+44 20 7946 0' + num.slice(-3), city, pc, 'Head Office', 'GB']));
    }
    const contacts: [number, string, string, string][] = [
      [0, 'Sarah', 'Mitchell', 'Office Manager'], [1, 'James', 'Okafor', 'Finance Director'], [2, 'Priya', 'Shah', 'Owner'],
      [3, 'Tom', 'Davies', 'Store Operations'], [4, 'Emma', 'Clarke', 'Estates Manager'], [5, 'Daniel', 'Novak', 'Facilities Lead'],
      [6, 'Grace', 'Adeyemi', 'Operations Director'], [7, 'Oliver', 'Hughes', 'Head of Corporate Real Estate'],
    ];
    const con: number[] = [];
    for (const [a, f, l, t] of contacts) con.push(await ins('INSERT INTO crm_contacts (account_id,first_name,last_name,email,job_title,phone) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [acc[a], f, l, `${f.toLowerCase()}.${l.toLowerCase()}@example.co.uk`, t, '+44 7700 900' + String(100 + a)]));

    const today = new Date();
    const d = (months: number, day = 1) => { const x = new Date(Date.UTC(today.getFullYear(), today.getMonth() + months, day)); return x.toISOString().slice(0, 10); };

    const leaseRows: [number, number, string, string, number, string][] = [
      [units[0], acc[2], d(-30), d(30), 140000, 'Quarterly'],
      [units[1], acc[0], d(-48), d(5), 500000, 'Quarterly'],
      [units[2], acc[1], d(-20), d(40), 515000, 'Quarterly'],
      [units[5], acc[3], d(-60), d(9), 205000, 'Quarterly'],
      [units[6], acc[4], d(-12), d(48), 150000, 'Monthly'],
      [units[8], acc[5], d(-36), d(84), 600000, 'Quarterly'],
      [units[9], acc[6], d(-6), d(114), 595000, 'Quarterly'],
    ];
    const leases: number[] = [];
    for (const [u, a, s, e, rent, freq] of leaseRows) {
      const id = await ins('INSERT INTO leases (unit_id,account_id,start_date,end_date,annual_rent,rent_frequency,deposit,review_date,lease_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id', [u, a, s, e, rent, freq, rent / 4, d(3), 'TMP']);
      await c.query('UPDATE leases SET lease_ref=$1 WHERE id=$2', [`LSE-${String(id).padStart(5, '0')}`, id]);
      leases.push(id);
    }

    await c.query(`INSERT INTO insurance_policies (building_id,insurer,policy_number,cover_type,sum_insured,premium,start_date,end_date) VALUES
      ($1,'Aviva','AV-55120','Buildings',42000000,38500,$4,$5),
      ($2,'Allianz','AZ-77801','Buildings',21000000,19200,$4,$5),
      ($3,'Zurich','ZU-33019','Buildings',26000000,22800,$4,$5),
      ($1,'Hiscox','HX-10021','Terrorism',42000000,6400,$4,$6)`, [b1, b2, b3, d(-6), d(6), d(1)]);

    await c.query(`INSERT INTO risks (building_id,title,category,likelihood,impact,owner,mitigation,status) VALUES
      ($1,'Fire risk assessment overdue','Fire Safety',3,5,'H&S Manager','Book assessor for next month','Open'),
      ($1,'Lift modernisation required','Asset Condition',4,3,'Facilities','Capex request for 2027 budget','Open'),
      ($2,'Flood risk - car park drainage','Environmental',2,4,'Property Manager','Install additional gullies','Mitigating'),
      ($3,'EPC rating below 2027 minimum','Compliance',3,4,'Sustainability Lead','LED + solar retrofit project','Open'),
      ($2,'Tenant concentration - anchor unit','Financial',2,5,'Asset Manager','Diversify tenant mix','Accepted')`, [b1, b2, b3]);

    const suppliers: [string, string, string][] = [
      ['Apex Facilities Services', 'Maintenance', 'ops@apexfm.co.uk'],
      ['BrightSpark Electrical', 'Electrical', 'jobs@brightspark.co.uk'],
      ['ClearView Cleaning', 'Cleaning', 'contracts@clearview.co.uk'],
      ['Guardian Security Ltd', 'Security', 'control@guardiansec.co.uk'],
      ['Coolair HVAC', 'HVAC', 'service@coolair.co.uk'],
    ];
    const sup: number[] = [];
    for (const [n, cat, email] of suppliers) sup.push(await ins("INSERT INTO suppliers (name,category,email,phone,city,vat_number,status) VALUES ($1,$2,$3,'+44 161 496 0000','Manchester','GB' || (100000000 + floor(random()*899999999))::bigint,'Approved') RETURNING id", [n, cat, email]));

    await c.query(`INSERT INTO supplier_contracts (supplier_id,building_id,title,start_date,end_date,annual_value,status) VALUES
      ($1,$6,'Planned preventative maintenance',$7,$8,84000,'Active'),
      ($3,$6,'Office cleaning contract',$7,$9,62000,'Active'),
      ($4,NULL,'Portfolio security guarding',$7,$8,148000,'Active'),
      ($5,$10,'HVAC servicing',$7,$9,36000,'Active'),
      ($2,$10,'Electrical testing (EICR)',$7,$9,12500,'Active')`, [sup[0], sup[1], sup[2], sup[3], sup[4], b1, d(-12), d(24), d(2), b2]);

    const assets: [number, string, string, string, number][] = [
      [b1, 'Chiller 1', 'HVAC', 'Carrier', 2], [b1, 'Passenger Lift A', 'Lifts', 'Otis', 1], [b1, 'Fire Alarm Panel', 'Fire Safety', 'Gent', 0],
      [b2, 'Car Park Barrier', 'Access Control', 'FAAC', 3], [b3, 'Loading Dock Leveller 1', 'Mechanical', 'Hormann', 1], [b3, 'Solar PV Array', 'Energy', 'SunPower', 6],
    ];
    const ast: number[] = [];
    for (const [b, n, cat, man, m] of assets) {
      const id = await ins("INSERT INTO assets (building_id,name,category,manufacturer,install_date,condition,next_service_date,asset_tag) VALUES ($1,$2,$3,$4,$5,'Good',$6,'TMP') RETURNING id", [b, n, cat, man, d(-60), d(m, 15)]);
      await c.query('UPDATE assets SET asset_tag=$1 WHERE id=$2', [`AST-${String(id).padStart(5, '0')}`, id]);
      ast.push(id);
    }

    const wos: [number, number | null, number, string, string, string, string, number][] = [
      [b1, ast[0], sup[4], 'Chiller fault - high pressure alarm', 'Reactive', 'High', 'In Progress', 1850],
      [b1, ast[1], sup[0], 'Lift A quarterly service', 'Planned', 'Medium', 'Scheduled', 650],
      [b2, ast[3], sup[0], 'Barrier arm damaged', 'Reactive', 'Medium', 'Open', 420],
      [b3, null, sup[1], 'Warehouse lighting failure bay 4', 'Reactive', 'High', 'Completed', 980],
      [b1, ast[2], sup[1], 'Fire alarm weekly test', 'Planned', 'Low', 'Completed', 0],
    ];
    const woIds: number[] = [];
    for (const [b, a, s, t, type, p, st, cost] of wos) {
      const id = await ins("INSERT INTO work_orders (building_id,asset_id,supplier_id,title,work_type,priority,status,cost,due_date,assigned_to,wo_number) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'FM Team','TMP') RETURNING id", [b, a, s, t, type, p, st, cost, d(0, 28)]);
      await c.query('UPDATE work_orders SET wo_number=$1 WHERE id=$2', [`WO-${String(id).padStart(5, '0')}`, id]);
      woIds.push(id);
    }

    const tickets: [string, string, string, string, string, number, number | null][] = [
      ['Incident', 'Facilities', 'Office too hot on 1st floor', 'P2', 'In Progress', b1, woIds[0]],
      ['Service Request', 'Access', 'New access passes for 5 starters', 'P4', 'New', b1, null],
      ['Incident', 'Security', 'Tailgating reported at main entrance', 'P2', 'New', b1, null],
      ['Incident', 'Maintenance', 'Car park barrier stuck open', 'P3', 'Assigned', b2, woIds[2]],
      ['Service Request', 'Facilities', 'Meeting room AV setup', 'P4', 'Resolved', b1, null],
      ['Incident', 'Maintenance', 'Lights out in warehouse bay 4', 'P2', 'Closed', b3, woIds[3]],
    ];
    for (const [type, cat, title, p, st, b, wo] of tickets) {
      const id = await ins("INSERT INTO service_tickets (ticket_type,category,title,priority,status,building_id,work_order_id,reported_by,assigned_to,resolved_at,ticket_number) VALUES ($1,$2,$3,$4,$5,$6,$7,'Tenant portal','Service Desk', CASE WHEN $5 IN ('Resolved','Closed') THEN now() ELSE NULL END,'TMP') RETURNING id", [type, cat, title, p, st, b, wo]);
      await c.query('UPDATE service_tickets SET ticket_number=$1 WHERE id=$2', [`${type === 'Incident' ? 'INC' : 'REQ'}-${String(id).padStart(5, '0')}`, id]);
    }

    await c.query(`INSERT INTO knowledge_articles (title,category,body) VALUES
      ('How to report a building fault','Facilities','Raise a ticket in Service Desk with the building, location and photos. P1 issues (flood, fire, security breach) must also be phoned to the 24/7 helpdesk.'),
      ('Visitor access procedure','Security','All visitors must be pre-registered by a tenant host at least 24 hours in advance and sign in at reception with photo ID.'),
      ('Out-of-hours HVAC requests','HVAC','Air conditioning outside 08:00-18:00 must be booked 48 hours ahead. Charges are recovered via service charge.'),
      ('Service charge year-end process','Finance','Service charge reconciliations are issued within 6 months of year end. Balancing charges are invoiced from Business Central.')`);

    for (let i = 0; i < 3; i++) {
      await c.query(`INSERT INTO purchase_orders (supplier_id,building_id,order_date,description,amount,gl_account_no,status,po_number) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [sup[i], [b1, b2, b3][i], d(-i), ['Chiller compressor replacement', 'Quarterly deep clean', 'Security guarding - Q4'][i], [12400, 4800, 37000][i], ['60100', '60400', '60400'][i], ['Approved', 'Ordered', 'Received'][i], `PO-${String(i + 1).padStart(5, '0')}`]);
    }

    // GL transactions: rent charges for last 3 quarters, plus some costs
    let doc = 1;
    for (let q = 3; q >= 1; q--) {
      for (let i = 0; i < leaseRows.length; i++) {
        const amt = leaseRows[i][4] / 4;
        const bld = [b1, b1, b1, b2, b2, b3, b3][i];
        await c.query(`INSERT INTO gl_transactions (posting_date,document_no,gl_account_no,balancing_account_no,description,amount,building_id,lease_id,source,bc_status) VALUES ($1,$2,'13100','40100',$3,$4,$5,$6,'Rent Charge',$7)`,
          [d(-q * 3), `HZN-${String(doc++).padStart(5, '0')}`, `Quarterly rent - ${accounts[acc.indexOf(leaseRows[i][1])][0]}`, amt, bld, leases[i], q === 1 ? 'Pending' : 'Posted']);
      }
    }
    const costs: [number, string, number, string][] = [[b1, '60100', 18600, 'Reactive maintenance'], [b1, '60200', 42100, 'Electricity'], [b2, '60100', 7400, 'Repairs'], [b3, '60200', 31800, 'Electricity'], [b1, '60300', 38500, 'Insurance premium'], [b2, '60400', 22100, 'Cleaning & security']];
    for (const [b, gl, amt, desc] of costs) {
      await c.query(`INSERT INTO gl_transactions (posting_date,document_no,gl_account_no,balancing_account_no,description,amount,building_id,source,bc_status) VALUES ($1,$2,$3,'10100',$4,$5,$6,'Purchase','Posted')`, [d(-2), `HZN-${String(doc++).padStart(5, '0')}`, gl, desc, amt, b]);
    }

    const fy = today.getFullYear();
    for (const [b, gl, amt] of [[b1, '40100', 1700000], [b2, '40100', 520000], [b3, '40100', 1200000], [b1, '60100', 60000], [b2, '60100', 25000], [b1, '60200', 150000], [b3, '60200', 110000], [b1, '60300', 40000]] as [number, string, number][]) {
      await c.query('INSERT INTO budgets (name,fiscal_year,gl_account_no,building_id,amount) VALUES ($1,$2,$3,$4,$5)', [`FY${fy} Operating Budget`, fy, gl, b, amt]);
    }

    for (let m = 11; m >= 0; m--) {
      for (const [b, base] of [[b1, 92000], [b2, 41000], [b3, 68000]] as [number, number][]) {
        const seasonal = 1 + 0.18 * Math.cos(((today.getMonth() - m) / 12) * 2 * Math.PI);
        const kwh = Math.round(base * seasonal * (0.95 + Math.random() * 0.1));
        const gas = Math.round(base * 0.4 * seasonal);
        await c.query('INSERT INTO energy_readings (building_id,period_month,electricity_kwh,gas_kwh,water_m3,co2_kg) VALUES ($1,$2,$3,$4,$5,$6)', [b, d(-m), kwh, gas, Math.round(base / 400), Math.round(kwh * 0.207 + gas * 0.183)]);
      }
    }

    await c.query(`INSERT INTO crm_opportunities (name,account_id,unit_id,stage,estimated_value,probability,close_date) VALUES
      ('Woodgrove Bank - 4th floor letting',$1,$2,'Propose',540000,60,$4),
      ('Contoso Legal - lease renewal',$5,$6,'Develop',500000,75,$7),
      ('Northgate U3 - pop-up retail',NULL,$3,'Qualify',115000,20,$7)`, [acc[7], units[4], units[7], d(2), acc[0], units[1], d(4)]);
    await c.query(`INSERT INTO crm_tasks (subject,account_id,due_date,priority,status,owner) VALUES
      ('Send heads of terms to Woodgrove',$1,$3,'High','Open','Asset Manager'),
      ('Renewal meeting with Contoso Legal',$2,$4,'High','Open','Asset Manager'),
      ('Quarterly tenant check-in',$5,$4,'Normal','Open','Property Manager')`, [acc[7], acc[0], d(0, 20), d(1, 5), acc[5]]);
    await c.query(`INSERT INTO crm_cases (title,account_id,contact_id,case_type,priority,status,description) VALUES
      ('Query on service charge budget',$1,$2,'Query','Normal','Open','Tenant asks for breakdown of the security line.'),
      ('Request to sub-let part of floor',$3,$4,'Request','High','In Progress','Landlord consent required.'),
      ('Complaint - car park cleanliness',$5,$6,'Complaint','Normal','Resolved','Addressed with cleaning contractor.')`, [acc[1], con[1], acc[0], con[0], acc[3], con[3]]);
    for (let i = 0; i < 7; i++) {
      await c.query('INSERT INTO client_surveys (account_id,survey_date,nps_score,satisfaction,comments) VALUES ($1,$2,$3,$4,$5)', [acc[i], d(-(i % 4)), [9, 8, 10, 6, 7, 9, 4][i], [5, 4, 5, 3, 4, 5, 2][i], ['Very responsive team', 'Good overall', 'Excellent building', 'Car park issues', 'Fine', 'Great service', 'Slow response on repairs'][i]]);
    }

    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
