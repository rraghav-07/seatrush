// npm run test:race loads this first. config.js then uses the Docker databases of
// npm run load:db, with the database seatrush_test, and never reads server/.env.
process.env.LOCAL_TEST = 'true'
