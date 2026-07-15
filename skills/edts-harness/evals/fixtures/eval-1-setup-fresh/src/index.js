const express = require('express');
const app = express();
app.use(express.json());

const widgets = [];

app.get('/api/widgets', (req, res) => {
  res.json(widgets);
});

app.post('/api/widgets', (req, res) => {
  widgets.push(req.body);
  res.status(201).json(req.body);
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`widget-api listening on ${port}`));

module.exports = app;
