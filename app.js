// Start file for hosting that loads the app with require() (cPanel / Passenger).
// server.js only listens when it is run directly, so this file starts it here.
process.chdir(__dirname); // so .env is found whatever folder the host starts in
const app = require('./server');

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Restock running on port ${PORT}`));
