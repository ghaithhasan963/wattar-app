select set_config('request.jwt.claims', '{"role":"service_role"}', true);

UPDATE public.game_configs
SET settings = jsonb_build_object(
  'loss_symbols', jsonb_build_array('🍋','🍇','🍀','🔷'),
  'paylines', jsonb_build_array(
    jsonb_build_array(1,1,1,1), jsonb_build_array(2,2,2,2), jsonb_build_array(0,0,0,0), jsonb_build_array(3,3,3,3),
    jsonb_build_array(0,1,2,3), jsonb_build_array(3,2,1,0), jsonb_build_array(1,0,0,1), jsonb_build_array(2,3,3,2),
    jsonb_build_array(0,1,1,0), jsonb_build_array(3,2,2,3)
  ),
  'tiers', jsonb_build_array(
    jsonb_build_object('symbol','🍒','multiplier',1.5,'probability',0.04,'count',3,'kind','line'),
    jsonb_build_object('symbol','🍒','multiplier',4,'probability',0.008,'count',4,'kind','line'),
    jsonb_build_object('symbol','🔔','multiplier',3,'probability',0.015,'count',3,'kind','line'),
    jsonb_build_object('symbol','🔔','multiplier',8,'probability',0.004,'count',4,'kind','line'),
    jsonb_build_object('symbol','⭐','multiplier',5,'probability',0.008,'count',3,'kind','line'),
    jsonb_build_object('symbol','⭐','multiplier',15,'probability',0.0015,'count',4,'kind','line'),
    jsonb_build_object('symbol','💎','multiplier',10,'probability',0.003,'count',3,'kind','line'),
    jsonb_build_object('symbol','💎','multiplier',30,'probability',0.0006,'count',4,'kind','line'),
    jsonb_build_object('symbol','🃏','multiplier',5,'probability',0.003,'count',3,'kind','scatter')
  ),
  'bonus_buy', jsonb_build_object(
    'enabled', true,
    'cost_multiplier', 60,
    'tiers', jsonb_build_array(
      jsonb_build_object('symbol','🍒','multiplier',8,'probability',0.16,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','🔔','multiplier',20,'probability',0.08,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','⭐','multiplier',45,'probability',0.035,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','💎','multiplier',120,'probability',0.012,'count',4,'kind','bonus'),
      jsonb_build_object('symbol','🃏','multiplier',25,'probability',0.04,'count',3,'kind','scatter'),
      jsonb_build_object('symbol','🃏','multiplier',80,'probability',0.008,'count',4,'kind','scatter')
    )
  )
)
WHERE game_type = 'slots'
  AND NOT (settings ? 'paylines');