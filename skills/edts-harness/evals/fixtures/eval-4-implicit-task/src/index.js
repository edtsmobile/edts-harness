const express = require('express');

const app = express();
app.use(express.json());

const orders = [];

app.post('/api/orders', (req, res) => {
  orders.push(req.body);
  res.status(201).json(req.body);
});

module.exports = app;
