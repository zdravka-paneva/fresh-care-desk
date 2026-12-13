-- Fresh Care Desk: seed deliveries (Appendix B, dates relative to the day of seeding) + boundary test deliveries
-- On exam day re-run the "shift demo dates" step from README so that "today - N days" is correct again.

insert into public.deliveries (delivery_number, customer_name, customer_email, box_type, recipes_count, portions, delivery_date, amount_eur, delivery_status) values
  ('FB-30411', 'Виктория Ангелова', 'viktoria.angelova@example.com', 'Classic', 3, 2, current_date - 1,  36.90, 'Доставена'),
  ('FB-30412', 'Стефан Маринов',    's.marinov@example.com',         'Family',  4, 4, current_date - 1,  79.90, 'Доставена'),
  ('FB-30413', 'Радост Илиева',     'radost.ilieva@example.com',     'Classic', 3, 2, current_date - 5,  36.90, 'Доставена'),
  ('FB-30414', 'Камен Петков',      'kamen.petkov@example.com',      'Veggie',  3, 2, current_date - 12, 34.90, 'Доставена'),
  ('FB-30415', 'Jonas Weber',       'jonas.weber@example.de',        'Classic', 3, 2, current_date,      36.90, 'В доставка'),
  ('FB-30416', 'Илияна Тодорова',   'iliyana.t@example.com',         'Fit',     4, 2, current_date - 2,  44.90, 'Доставена'),
  ('FB-30417', 'Борис Христов',     'b.hristov@example.com',         'Veggie',  3, 2, current_date - 1,  34.90, 'Доставена'),
  ('FB-30418', 'Надя Колева',       'nadya.koleva@example.com',      'Classic', 3, 2, current_date - 6,  36.90, 'Доставена'),
  -- boundary test deliveries (not in Appendix B; allowed as extra test data)
  ('FB-30419', 'Тест Граница',      'test.boundary40@example.com',   'Fit',     4, 2, current_date - 2,  40.00, 'Доставена'),
  ('FB-30420', 'Тест Дентри',       'test.day3@example.com',         'Classic', 3, 2, current_date - 3,  36.90, 'Доставена'),
  ('FB-30421', 'Тест Денседем',     'test.day7@example.com',         'Classic', 3, 2, current_date - 7,  36.90, 'Доставена'),
  ('FB-30422', 'Тест Деносем',      'test.day8@example.com',         'Classic', 3, 2, current_date - 8,  36.90, 'Доставена');
