const locations = require('./service');

module.exports = function mountRoutes(app, {  }) {
  app.get('/locations/governorates', (req, res) => res.json(locations.governorates));
  app.get('/locations/governorates/:id/districts', (req, res) => {
    res.json(locations.districts.filter((d) => d.governorateId === req.params.id));
  });

  // ---------- الملف الشخصي ----------

};
