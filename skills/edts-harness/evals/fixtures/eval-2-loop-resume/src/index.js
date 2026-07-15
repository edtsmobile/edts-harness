const express = require('express');
const app = express();
app.use(express.json());

const orders = [];

app.get('/api/orders', (req, res) => {
  res.json(orders);
});

app.post('/api/orders', (req, res) => {
  orders.push(req.body);
  res.status(201).json(req.body);
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`order-service listening on ${port}`));

module.exports = app;
