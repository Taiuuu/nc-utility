INSERT INTO public.features (code, description)
VALUES
  ('monitor.basic', 'Monitor de rendimiento básico'),
  ('pc-profile.export', 'Ficha de PC y exportación'),
  ('tweaks.office', 'Tweaks para PC de oficina'),
  ('tweaks.gaming', 'Tweaks para gaming'),
  ('tweaks.advanced', 'Tweaks avanzados'),
  ('packs.premium', 'Packs premium firmados'),
  ('tools.extras', 'Herramientas extra (drivers, DNS, limpieza)'),
  ('before-after.report', 'Reporte antes/después')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.plans (code, name, description, duration_days, sort_order)
VALUES
  ('free', 'Gratuito', 'Funciones esenciales gratuitas.', NULL, 0),
  ('office', 'Oficina', 'Funciones para equipos de oficina.', NULL, 10),
  ('gaming', 'Gaming', 'Funciones para equipos de gaming.', NULL, 20),
  ('gaming-plus', 'Gaming Plus', 'Acceso completo a las funciones premium.', NULL, 30)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.plan_features (plan_id, feature_code)
SELECT plans.id, feature_map.feature_code
FROM (
  VALUES
    ('free', 'monitor.basic'),
    ('free', 'pc-profile.export'),
    ('office', 'monitor.basic'),
    ('office', 'pc-profile.export'),
    ('office', 'tweaks.office'),
    ('office', 'tools.extras'),
    ('gaming', 'monitor.basic'),
    ('gaming', 'pc-profile.export'),
    ('gaming', 'tweaks.office'),
    ('gaming', 'tools.extras'),
    ('gaming', 'tweaks.gaming'),
    ('gaming', 'before-after.report'),
    ('gaming-plus', 'monitor.basic'),
    ('gaming-plus', 'pc-profile.export'),
    ('gaming-plus', 'tweaks.office'),
    ('gaming-plus', 'tools.extras'),
    ('gaming-plus', 'tweaks.gaming'),
    ('gaming-plus', 'before-after.report'),
    ('gaming-plus', 'tweaks.advanced'),
    ('gaming-plus', 'packs.premium')
) AS feature_map(plan_code, feature_code)
JOIN public.plans AS plans ON plans.code = feature_map.plan_code
JOIN public.features AS features ON features.code = feature_map.feature_code
ON CONFLICT (plan_id, feature_code) DO NOTHING;