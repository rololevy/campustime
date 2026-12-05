-- =============================================================================
-- CampusTime · Catálogo nacional por área de estudio
--
-- El catálogo inicial tenía una sola categoría de materias, con las del primer
-- año de ingeniería de la UTN. La plataforma es para cualquier universidad del
-- país, así que las materias se ordenan por área y se suman materias comunes
-- de otras carreras. Es solo un punto de partida: cualquiera puede proponer
-- una materia nueva y se usa sin esperar revisión.
--
-- Las materias existentes conservan su id y su slug (las habilidades que ya
-- cargó la gente no cambian); solo cambian de categoría algunas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Categorías: "Materias básicas" pasa a ser el área de exactas e ingeniería
-- -----------------------------------------------------------------------------

update public.skill_categories
   set slug = 'exactas-e-ingenieria', name = 'Exactas, naturales e ingeniería', sort_order = 10
 where slug = 'materias-basicas';

insert into public.skill_categories (slug, name, sort_order) values
  ('salud', 'Salud', 20),
  ('sociales-y-humanidades', 'Sociales y humanidades', 30),
  ('derecho', 'Derecho', 40),
  ('economicas', 'Económicas y administración', 50),
  ('arquitectura-y-diseno', 'Arquitectura y diseño', 60);

update public.skill_categories c
   set sort_order = v.sort_order
  from (values
    ('programacion', 70),
    ('idiomas', 80),
    ('herramientas', 90),
    ('habilidades-academicas', 100),
    ('arte-y-deporte', 110)
  ) as v (slug, sort_order)
 where c.slug = v.slug;

-- -----------------------------------------------------------------------------
-- Materias que ya existían: cambian de área o suman nombres de otras carreras
-- -----------------------------------------------------------------------------

update public.skills s
   set category_id = c.id
  from (values
    ('ingles-1', 'idiomas'),
    ('ingles-2', 'idiomas'),
    ('economia', 'economicas'),
    ('legislacion', 'derecho')
  ) as v (skill_slug, category_slug)
  join public.skill_categories c on c.slug = v.category_slug
 where s.slug = v.skill_slug;

update public.skills s
   set aliases = s.aliases || v.extra
  from (values
    ('analisis-matematico-1', array['Cálculo I', 'Cálculo 1']),
    ('analisis-matematico-2', array['Cálculo II', 'Cálculo 2']),
    ('economia', array['Introducción a la Economía', 'Economía I'])
  ) as v (slug, extra)
 where s.slug = v.slug;

-- -----------------------------------------------------------------------------
-- Materias nuevas
-- -----------------------------------------------------------------------------

insert into public.skills (slug, name, category_id, aliases, status)
select v.slug, v.name, c.id, v.aliases, 'approved'
from (values
  -- Exactas, naturales e ingeniería
  ('exactas-e-ingenieria', 'matematica', 'Matemática', array['Matemática de ingreso', 'Matemática básica', 'Matemática CBC']),
  ('exactas-e-ingenieria', 'fisica-3', 'Física III', array['Física 3', 'F3']),
  ('exactas-e-ingenieria', 'quimica-organica', 'Química Orgánica', array['Orgánica']),
  ('exactas-e-ingenieria', 'biologia', 'Biología', array['Biología general', 'Biología CBC']),
  ('exactas-e-ingenieria', 'analisis-numerico', 'Análisis Numérico', array['Cálculo Numérico', 'Métodos Numéricos']),
  ('exactas-e-ingenieria', 'matematica-discreta', 'Matemática Discreta', array['Discreta']),
  ('exactas-e-ingenieria', 'termodinamica', 'Termodinámica', array[]::text[]),
  ('exactas-e-ingenieria', 'estatica-y-resistencia-de-materiales', 'Estática y Resistencia de Materiales', array['Resistencia de Materiales', 'Estabilidad']),
  ('exactas-e-ingenieria', 'electrotecnia', 'Electrotecnia', array['Circuitos eléctricos', 'Teoría de Circuitos']),
  ('exactas-e-ingenieria', 'mecanica-de-los-fluidos', 'Mecánica de los Fluidos', array['Fluidos']),
  -- Salud
  ('salud', 'anatomia', 'Anatomía', array[]::text[]),
  ('salud', 'fisiologia', 'Fisiología', array[]::text[]),
  ('salud', 'histologia', 'Histología', array['Histología y Embriología', 'Embriología']),
  ('salud', 'biologia-celular', 'Biología Celular y Molecular', array['Biología Celular', 'Biología Molecular']),
  ('salud', 'bioquimica', 'Bioquímica', array['Química Biológica']),
  ('salud', 'microbiologia', 'Microbiología', array['Microbiología y Parasitología']),
  ('salud', 'farmacologia', 'Farmacología', array[]::text[]),
  ('salud', 'patologia', 'Patología', array['Anatomía Patológica']),
  ('salud', 'semiologia-medica', 'Semiología médica', array[]::text[]),
  ('salud', 'salud-publica', 'Salud Pública', array['Epidemiología']),
  ('salud', 'psicologia-general', 'Psicología General', array['Introducción a la Psicología']),
  -- Sociales y humanidades
  ('sociales-y-humanidades', 'introduccion-al-pensamiento-cientifico', 'Introducción al Pensamiento Científico', array['IPC', 'Pensamiento Científico']),
  ('sociales-y-humanidades', 'sociedad-y-estado', 'Sociedad y Estado', array['ICSE', 'Introducción al Conocimiento de la Sociedad y el Estado']),
  ('sociales-y-humanidades', 'semiologia', 'Semiología', array['Análisis del discurso']),
  ('sociales-y-humanidades', 'sociologia', 'Sociología', array['Introducción a la Sociología']),
  ('sociales-y-humanidades', 'filosofia', 'Filosofía', array['Introducción a la Filosofía']),
  ('sociales-y-humanidades', 'antropologia', 'Antropología', array[]::text[]),
  ('sociales-y-humanidades', 'ciencia-politica', 'Ciencia Política', array[]::text[]),
  ('sociales-y-humanidades', 'historia-argentina', 'Historia Argentina', array[]::text[]),
  ('sociales-y-humanidades', 'metodologia-de-la-investigacion', 'Metodología de la Investigación', array['Metodología']),
  ('sociales-y-humanidades', 'pedagogia', 'Pedagogía', array['Didáctica']),
  ('sociales-y-humanidades', 'teoria-de-la-comunicacion', 'Teoría de la Comunicación', array['Comunicación']),
  ('sociales-y-humanidades', 'literatura', 'Literatura', array['Teoría Literaria']),
  -- Derecho
  ('derecho', 'introduccion-al-derecho', 'Introducción al Derecho', array['Teoría General del Derecho']),
  ('derecho', 'derecho-constitucional', 'Derecho Constitucional', array[]::text[]),
  ('derecho', 'derecho-civil', 'Derecho Civil', array[]::text[]),
  ('derecho', 'derecho-penal', 'Derecho Penal', array[]::text[]),
  ('derecho', 'derecho-romano', 'Derecho Romano', array[]::text[]),
  ('derecho', 'derecho-comercial', 'Derecho Comercial', array[]::text[]),
  ('derecho', 'derecho-administrativo', 'Derecho Administrativo', array[]::text[]),
  ('derecho', 'derecho-del-trabajo', 'Derecho del Trabajo', array['Derecho Laboral']),
  ('derecho', 'derecho-procesal', 'Derecho Procesal', array[]::text[]),
  ('derecho', 'derechos-humanos', 'Derechos Humanos', array['DDHH']),
  -- Económicas y administración
  ('economicas', 'microeconomia', 'Microeconomía', array[]::text[]),
  ('economicas', 'macroeconomia', 'Macroeconomía', array[]::text[]),
  ('economicas', 'contabilidad', 'Contabilidad', array['Contabilidad Básica', 'Contabilidad I']),
  ('economicas', 'administracion', 'Administración', array['Administración General', 'Teoría de la Administración']),
  ('economicas', 'matematica-financiera', 'Matemática Financiera', array['Cálculo Financiero']),
  ('economicas', 'costos', 'Costos', array['Contabilidad de Costos']),
  ('economicas', 'finanzas', 'Finanzas', array['Administración Financiera']),
  ('economicas', 'impuestos', 'Impuestos', array['Tributación', 'Teoría y Técnica Impositiva']),
  ('economicas', 'marketing', 'Marketing', array['Comercialización']),
  -- Arquitectura y diseño
  ('arquitectura-y-diseno', 'morfologia', 'Morfología', array[]::text[]),
  ('arquitectura-y-diseno', 'proyecto-arquitectonico', 'Proyecto Arquitectónico', array['Arquitectura', 'Diseño Arquitectónico']),
  ('arquitectura-y-diseno', 'historia-de-la-arquitectura', 'Historia de la Arquitectura', array[]::text[]),
  ('arquitectura-y-diseno', 'construcciones', 'Construcciones', array[]::text[]),
  ('arquitectura-y-diseno', 'estructuras', 'Estructuras', array[]::text[]),
  ('arquitectura-y-diseno', 'diseno-grafico', 'Diseño Gráfico', array[]::text[]),
  ('arquitectura-y-diseno', 'tipografia', 'Tipografía', array[]::text[]),
  ('arquitectura-y-diseno', 'diseno-industrial', 'Diseño Industrial', array[]::text[]),
  -- Idiomas
  ('idiomas', 'aleman', 'Alemán', array[]::text[]),
  ('idiomas', 'italiano', 'Italiano', array[]::text[]),
  ('idiomas', 'lengua-de-senas-argentina', 'Lengua de Señas Argentina', array['LSA', 'Lengua de señas']),
  -- Herramientas y software
  ('herramientas', 'photoshop', 'Photoshop', array['Adobe Photoshop', 'Edición de fotos']),
  ('herramientas', 'revit', 'Revit', array[]::text[]),
  ('herramientas', 'sketchup', 'SketchUp', array['Modelado 3D']),
  -- Habilidades académicas
  ('habilidades-academicas', 'normas-apa', 'Normas APA', array['APA', 'Citas y referencias']),
  ('habilidades-academicas', 'tesis-y-trabajo-final', 'Tesis y trabajo final', array['Tesina', 'Trabajo final', 'Tesis'])
) as v (category_slug, slug, name, aliases)
join public.skill_categories c on c.slug = v.category_slug;
