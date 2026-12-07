require('dotenv').config();
const { Client } = require('pg');
const client = new Client({ connectionString: process.env.DATABASE_URL });
client.connect()
  .then(() => client.query('SELECT * FROM "specification_definitions" WHERE "id" = \'cmumjc4tc00078ws9bivllx9c\''))
  .then(async (res) => {
     if (res.rows.length > 0) {
        const group = await client.query('SELECT * FROM "specification_groups" WHERE "id" = $1', [res.rows[0].group_id]);
        console.log('ProductTypeId:', group.rows[0].product_type_id);
     }
  })
  .catch(err => console.error(err))
  .finally(() => client.end());
