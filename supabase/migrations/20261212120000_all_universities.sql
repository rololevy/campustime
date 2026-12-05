-- =============================================================================
-- CampusTime · Todas las universidades e institutos universitarios del país
--
-- Fuente: "Listado de instituciones universitarias integrantes del sistema
-- universitario nacional" (Subsecretaría de Políticas Universitarias, diciembre
-- de 2024). Se suman las instituciones nacionales, privadas (con autorización
-- definitiva y provisoria) y provinciales que todavía no estaban registradas.
--
-- Cada dominio es el del sitio oficial de la institución, y se verificó que:
--   - reciba email (tiene registro MX);
--   - su sitio sea el de esa institución (título del sitio, o una fuente
--     oficial que lo cite cuando el sitio no lo muestra).
-- Algunas suman un segundo dominio verificado (el sitio redirige a él o la
-- institución lo usa para su email).
--
-- Quedan afuera, para "Sumá tu universidad" o la verificación por constancia:
--   - las que no tienen un dominio propio confirmado (Instituto Universitario
--     CIAS, Instituto Universitario de Ciencias Empresariales);
--   - el Instituto Universitario Provincial de Seguridad de Jujuy, cuyo sitio
--     está en un dominio del gobierno provincial sin email;
--   - la FLACSO, la Universidad de Bologna (sede Buenos Aires) y los centros
--     de investigación y formación profesional del listado.
--
-- El email de estudiantes puede estar en un subdominio (por ejemplo,
-- alumnos.<dominio>): todos los dominios incluyen subdominios. Un dominio que no
-- coincide con ningún email no rompe nada; si alguno está mal, se corrige con
-- una migración nueva o desde el panel.
-- =============================================================================

with data (slug, name, short_name, kind, province, domains) as (
  values
    ('unrc', 'Universidad Nacional de Río Cuarto', 'UNRC', 'universidad_nacional', 'Córdoba', array['unrc.edu.ar']),
    ('unca', 'Universidad Nacional de Catamarca', 'UNCA', 'universidad_nacional', 'Catamarca', array['unca.edu.ar']),
    ('unlz', 'Universidad Nacional de Lomas de Zamora', 'UNLZ', 'universidad_nacional', 'Buenos Aires', array['unlz.edu.ar']),
    ('unlpam', 'Universidad Nacional de La Pampa', 'UNLPam', 'universidad_nacional', 'La Pampa', array['unlpam.edu.ar']),
    ('unam', 'Universidad Nacional de Misiones', 'UNaM', 'universidad_nacional', 'Misiones', array['unam.edu.ar']),
    ('unse', 'Universidad Nacional de Santiago del Estero', 'UNSE', 'universidad_nacional', 'Santiago del Estero', array['unse.edu.ar']),
    ('unsl', 'Universidad Nacional de San Luis', 'UNSL', 'universidad_nacional', 'San Luis', array['unsl.edu.ar']),
    ('uner', 'Universidad Nacional de Entre Ríos', 'UNER', 'universidad_nacional', 'Entre Ríos', array['uner.edu.ar']),
    ('unsj', 'Universidad Nacional de San Juan', 'UNSJ', 'universidad_nacional', 'San Juan', array['unsj.edu.ar']),
    ('unju', 'Universidad Nacional de Jujuy', 'UNJu', 'universidad_nacional', 'Jujuy', array['unju.edu.ar']),
    ('unicen', 'Universidad Nacional del Centro de la Provincia de Buenos Aires', 'UNICEN', 'universidad_nacional', 'Buenos Aires', array['unicen.edu.ar']),
    ('iupfa', 'Instituto Universitario de la Policía Federal Argentina', 'IUPFA', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['iupfa.edu.ar', 'universidad-policial.edu.ar']),
    ('unpsjb', 'Universidad Nacional de la Patagonia San Juan Bosco', 'UNPSJB', 'universidad_nacional', 'Chubut', array['unp.edu.ar']),
    ('unvm', 'Universidad Nacional de Villa María', 'UNVM', 'universidad_nacional', 'Córdoba', array['unvm.edu.ar']),
    ('unaf', 'Universidad Nacional de Formosa', 'UNaF', 'universidad_nacional', 'Formosa', array['unf.edu.ar']),
    ('unlar', 'Universidad Nacional de La Rioja', 'UNLaR', 'universidad_nacional', 'La Rioja', array['unlar.edu.ar']),
    ('unpa', 'Universidad Nacional de la Patagonia Austral', 'UNPA', 'universidad_nacional', 'Santa Cruz', array['unpa.edu.ar']),
    ('una', 'Universidad Nacional de las Artes', 'UNA', 'universidad_nacional', 'Ciudad Autónoma de Buenos Aires', array['una.edu.ar']),
    ('undec', 'Universidad Nacional de Chilecito', 'UNdeC', 'universidad_nacional', 'La Rioja', array['undec.edu.ar']),
    ('unnoba', 'Universidad Nacional del Noroeste de la Provincia de Buenos Aires', 'UNNOBA', 'universidad_nacional', 'Buenos Aires', array['unnoba.edu.ar']),
    ('iugna', 'Instituto Universitario de Gendarmería Nacional', 'IUGNA', 'instituto_universitario', null, array['iugna.edu.ar']),
    ('iusm', 'Instituto Universitario de Seguridad Marítima', 'IUSM', 'instituto_universitario', null, array['iusm.edu.ar']),
    ('unrn', 'Universidad Nacional de Río Negro', 'UNRN', 'universidad_nacional', 'Río Negro', array['unrn.edu.ar']),
    ('uncaus', 'Universidad Nacional del Chaco Austral', 'UNCAUS', 'universidad_nacional', 'Chaco', array['uncaus.edu.ar']),
    ('unm', 'Universidad Nacional de Moreno', 'UNM', 'universidad_nacional', 'Buenos Aires', array['unm.edu.ar']),
    ('unvime', 'Universidad Nacional de Villa Mercedes', 'UNViMe', 'universidad_nacional', 'San Luis', array['unvime.edu.ar']),
    ('uno', 'Universidad Nacional del Oeste', 'UNO', 'universidad_nacional', 'Buenos Aires', array['uno.edu.ar']),
    ('untdf', 'Universidad Nacional de Tierra del Fuego, Antártida e Islas del Atlántico Sur', 'UNTDF', 'universidad_nacional', 'Tierra del Fuego', array['untdf.edu.ar']),
    ('unpaz', 'Universidad Nacional de José C. Paz', 'UNPAZ', 'universidad_nacional', 'Buenos Aires', array['unpaz.edu.ar']),
    ('unlc', 'Universidad Nacional de los Comechingones', 'UNLC', 'universidad_nacional', 'San Luis', array['unlc.edu.ar']),
    ('undef', 'Universidad de la Defensa Nacional', 'UNDEF', 'universidad_nacional', null, array['undef.edu.ar']),
    ('unahur', 'Universidad Nacional de Hurlingham', 'UNAHUR', 'universidad_nacional', 'Buenos Aires', array['unahur.edu.ar']),
    ('unraf', 'Universidad Nacional de Rafaela', 'UNRaf', 'universidad_nacional', 'Santa Fe', array['unraf.edu.ar']),
    ('unau', 'Universidad Nacional del Alto Uruguay', 'UNAU', 'universidad_nacional', 'Misiones', array['unau.edu.ar']),
    ('unab', 'Universidad Nacional Guillermo Brown', 'UNAB', 'universidad_nacional', 'Buenos Aires', array['unab.edu.ar']),
    ('unipe', 'Universidad Pedagógica Nacional', 'UNIPE', 'universidad_nacional', 'Ciudad Autónoma de Buenos Aires', array['unipe.edu.ar']),
    ('unso', 'Universidad Nacional Raúl Scalabrini Ortiz', 'UNSO', 'universidad_nacional', 'Buenos Aires', array['unso.edu.ar']),
    ('unsada', 'Universidad Nacional de San Antonio de Areco', 'UNSAdA', 'universidad_nacional', 'Buenos Aires', array['unsada.edu.ar']),
    ('undelta', 'Universidad Nacional del Delta', 'UNDelta', 'universidad_nacional', 'Buenos Aires', array['undelta.edu.ar']),
    ('unpilar', 'Universidad Nacional Pilar', 'UNPilar', 'universidad_nacional', 'Buenos Aires', array['unpilar.edu.ar']),
    ('unez', 'Universidad Nacional de Ezeiza', 'UNEZ', 'universidad_nacional', 'Buenos Aires', array['upe.edu.ar']),
    ('unrt', 'Universidad Nacional de Río Tercero', 'UNRT', 'universidad_nacional', 'Córdoba', array['unrt.edu.ar']),
    ('unma', 'Universidad Nacional Madres de Plaza de Mayo', 'UNMa', 'universidad_nacional', 'Ciudad Autónoma de Buenos Aires', array['unma.edu.ar']),
    ('ucc', 'Universidad Católica de Córdoba', 'UCC', 'universidad_privada', 'Córdoba', array['ucc.edu.ar']),
    ('usal', 'Universidad del Salvador', 'USAL', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['usal.edu.ar']),
    ('ucsf', 'Universidad Católica de Santa Fe', 'UCSF', 'universidad_privada', 'Santa Fe', array['ucsf.edu.ar']),
    ('umsa', 'Universidad del Museo Social Argentino', 'UMSA', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['umsa.edu.ar']),
    ('umendoza', 'Universidad de Mendoza', 'U. de Mendoza', 'universidad_privada', 'Mendoza', array['um.edu.ar']),
    ('umaza', 'Universidad Juan Agustín Maza', 'UMaza', 'universidad_privada', 'Mendoza', array['umaza.edu.ar']),
    ('uccuyo', 'Universidad Católica de Cuyo', 'UCCuyo', 'universidad_privada', 'San Juan', array['uccuyo.edu.ar']),
    ('unsta', 'Universidad del Norte Santo Tomás de Aquino', 'UNSTA', 'universidad_privada', 'Tucumán', array['unsta.edu.ar']),
    ('ucse', 'Universidad Católica de Santiago del Estero', 'UCSE', 'universidad_privada', 'Santiago del Estero', array['ucse.edu.ar']),
    ('ub', 'Universidad de Belgrano', 'UB', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['ub.edu.ar']),
    ('ucalp', 'Universidad Católica de La Plata', 'UCALP', 'universidad_privada', 'Buenos Aires', array['ucalp.edu.ar']),
    ('unimoron', 'Universidad de Morón', 'U. de Morón', 'universidad_privada', 'Buenos Aires', array['unimoron.edu.ar']),
    ('uda', 'Universidad del Aconcagua', 'UDA', 'universidad_privada', 'Mendoza', array['uda.edu.ar']),
    ('udemm', 'Universidad de la Marina Mercante', 'UdeMM', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['udemm.edu.ar']),
    ('kennedy', 'Universidad Argentina John F. Kennedy', 'Kennedy', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['kennedy.edu.ar']),
    ('ucasal', 'Universidad Católica de Salta', 'UCASAL', 'universidad_privada', 'Salta', array['ucasal.edu.ar']),
    ('unotarial', 'Universidad Notarial Argentina', 'U. Notarial', 'universidad_privada', 'Buenos Aires', array['universidadnotarial.edu.ar']),
    ('caece', 'Universidad CAECE', 'CAECE', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['caece.edu.ar']),
    ('ucu', 'Universidad de Concepción del Uruguay', 'UCU', 'universidad_privada', 'Entre Ríos', array['ucu.edu.ar']),
    ('uch', 'Universidad Champagnat', 'UCH', 'universidad_privada', 'Mendoza', array['uch.edu.ar']),
    ('uai', 'Universidad Abierta Interamericana', 'UAI', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['uai.edu.ar']),
    ('cemic', 'Instituto Universitario CEMIC', 'IUC', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['cemic.edu.ar']),
    ('ugd', 'Universidad Gastón Dachary', 'UGD', 'universidad_privada', 'Misiones', array['ugd.edu.ar']),
    ('iunir', 'Instituto Universitario Italiano de Rosario', 'IUNIR', 'instituto_universitario', 'Santa Fe', array['iunir.edu.ar']),
    ('uap', 'Universidad Adventista del Plata', 'UAP', 'universidad_privada', 'Entre Ríos', array['uap.edu.ar']),
    ('maimonides', 'Universidad Maimónides', 'Maimónides', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['maimonides.edu']),
    ('ucine', 'Universidad del Cine', 'FUC', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['ucine.edu.ar']),
    ('favaloro', 'Universidad Favaloro', 'Favaloro', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['favaloro.edu.ar']),
    ('uces', 'Universidad de Ciencias Empresariales y Sociales', 'UCES', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['uces.edu.ar']),
    ('siglo21', 'Universidad Siglo 21', 'Siglo 21', 'universidad_privada', 'Córdoba', array['21.edu.ar', 'ues21.edu.ar']),
    ('uean', 'Universidad Escuela Argentina de Negocios', 'UEAN', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['uean.edu.ar', 'ean.edu.ar']),
    ('ufasta', 'Universidad FASTA', 'FASTA', 'universidad_privada', 'Buenos Aires', array['ufasta.edu.ar']),
    ('iugr', 'Instituto Universitario del Gran Rosario', 'UGR', 'instituto_universitario', 'Santa Fe', array['iugr.edu.ar', 'ugr.edu.ar']),
    ('ucp', 'Universidad de la Cuenca del Plata', 'UCP', 'universidad_privada', 'Corrientes', array['ucp.edu.ar']),
    ('ubp', 'Universidad Blas Pascal', 'UBP', 'universidad_privada', 'Córdoba', array['ubp.edu.ar']),
    ('isalud', 'Universidad ISALUD', 'ISALUD', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['isalud.edu.ar']),
    ('barcelo', 'Instituto Universitario de Ciencias de la Salud (Fundación Barceló)', 'Barceló', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['barcelo.edu.ar']),
    ('ucel', 'Universidad del Centro Educativo Latinoamericano', 'UCEL', 'universidad_privada', 'Santa Fe', array['ucel.edu.ar']),
    ('ucema', 'Universidad del CEMA', 'UCEMA', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['ucema.edu.ar']),
    ('ucongreso', 'Universidad de Congreso', 'U. de Congreso', 'universidad_privada', 'Mendoza', array['ucongreso.edu.ar']),
    ('uhiba', 'Universidad Hospital Italiano de Buenos Aires', 'UHIBA', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['hospitalitaliano.edu.ar']),
    ('uflo', 'Universidad de Flores', 'UFLO', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['uflo.edu.ar', 'uflouniversidad.edu.ar']),
    ('uspt', 'Universidad San Pablo-Tucumán', 'USPT', 'universidad_privada', 'Tucumán', array['uspt.edu.ar']),
    ('iucbc', 'Instituto Universitario de Ciencias Biomédicas de Córdoba', 'IUCBC', 'instituto_universitario', 'Córdoba', array['iucbc.edu.ar']),
    ('atlantida', 'Universidad Atlántida Argentina', 'UAA', 'universidad_privada', 'Buenos Aires', array['atlantida.edu.ar']),
    ('eut', 'Escuela Universitaria de Teología', 'EUT', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['eut.edu.ar']),
    ('eseade', 'Instituto Universitario ESEADE', 'ESEADE', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['eseade.edu.ar']),
    ('iuymca', 'Instituto Universitario YMCA', 'IUYMCA', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['iuymca.edu.ar']),
    ('iuas', 'Instituto Universitario del Agua y el Saneamiento', 'IUAS', 'instituto_universitario', null, array['iuas.edu.ar']),
    ('unisud', 'Universidad de la Integración Sudamericana', 'UniSud', 'universidad_privada', null, array['unisud.edu.ar']),
    ('upatagonia', 'Universidad Patagonia Argentina', 'UPatagonia', 'universidad_privada', 'Neuquén', array['upatagonia.edu.ar']),
    ('uevangelica', 'Universidad Evangélica', 'U. Evangélica', 'universidad_privada', null, array['uevangelica.edu.ar']),
    ('abarbanel', 'Instituto Universitario Isaac Abarbanel', 'IUA Abarbanel', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['abarbanel.edu.ar']),
    ('usba', 'Universidad del Sur de Buenos Aires', 'USBA', 'universidad_privada', null, array['usba.edu.ar']),
    ('unisal', 'Universidad Salesiana', 'UNISAL', 'universidad_privada', 'Buenos Aires', array['unisal.edu.ar']),
    ('ucami', 'Universidad Católica de las Misiones', 'UCAMI', 'universidad_privada', 'Misiones', array['ucami.edu.ar']),
    ('usi', 'Universidad de San Isidro Dr. Plácido Marín', 'USI', 'universidad_privada', 'Buenos Aires', array['usi.edu.ar']),
    ('ude', 'Universidad del Este', 'UDE', 'universidad_privada', 'Buenos Aires', array['ude.edu.ar']),
    ('iurp', 'Instituto Universitario River Plate', 'IURP', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['iuriverplate.edu.ar']),
    ('umet', 'Universidad Metropolitana para la Educación y el Trabajo', 'UMET', 'universidad_privada', 'Ciudad Autónoma de Buenos Aires', array['umet.edu.ar']),
    ('iusam', 'Instituto Universitario de Salud Mental de la Asociación Psicoanalítica de Buenos Aires', 'IUSAM', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['iusam.edu.ar']),
    ('iudpt', 'Instituto Universitario para el Desarrollo Productivo y Tecnológico Empresarial de la Argentina', 'IUDPT', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['iudpt.edu.ar']),
    ('uader', 'Universidad Autónoma de Entre Ríos', 'UADER', 'universidad_provincial', 'Entre Ríos', array['uader.edu.ar']),
    ('upso', 'Universidad Provincial del Sudoeste', 'UPSO', 'universidad_provincial', 'Buenos Aires', array['upso.edu.ar']),
    ('upc', 'Universidad Provincial de Córdoba', 'UPC', 'universidad_provincial', 'Córdoba', array['upc.edu.ar']),
    ('iupa', 'Instituto Universitario Patagónico de las Artes', 'IUPA', 'instituto_universitario', 'Río Negro', array['iupa.edu.ar']),
    ('udc', 'Universidad del Chubut', 'UDC', 'universidad_provincial', 'Chubut', array['udc.edu.ar']),
    ('uplab', 'Universidad Provincial de Laguna Blanca', 'UPLaB', 'universidad_provincial', 'Formosa', array['uplab.edu.ar']),
    ('iuse', 'Instituto Universitario de Seguridad', 'IUSE', 'instituto_universitario', 'Ciudad Autónoma de Buenos Aires', array['iuse.edu.ar']),
    ('udelaciudad', 'Universidad de la Ciudad de Buenos Aires', 'UdelaCiudad', 'universidad_provincial', 'Ciudad Autónoma de Buenos Aires', array['udelaciudad.edu.ar'])
),
inserted as (
  insert into public.institutions (slug, name, short_name, kind, province)
  select d.slug, d.name, d.short_name, d.kind::public.institution_kind, d.province
  from data d
  on conflict (slug) do nothing
  returning id, slug
)
insert into public.institution_domains (domain, institution_id, campus_id, include_subdomains)
select dom.domain, ins.id, null, true
from inserted ins
join data d on d.slug = ins.slug
cross join lateral unnest(d.domains) as dom (domain)
on conflict (domain) do nothing;

-- -----------------------------------------------------------------------------
-- Quien esperaba con uno de estos dominios queda acreditado, igual que cuando
-- el equipo aprueba un dominio desde el panel (admin_approve_domain): se activa
-- la afiliación (el bono de bienvenida sale por el trigger de siempre) y el
-- pedido de "Sumá tu universidad" queda aprobado.
-- -----------------------------------------------------------------------------

do $$
declare
  v_aff record;
  v_institution uuid;
  v_campus uuid;
begin
  for v_aff in
    select a.id, a.email from public.affiliations a where a.status = 'pending_domain' for update
  loop
    select r.institution_id, r.campus_id into v_institution, v_campus
    from public.resolve_email_domain(v_aff.email) r;

    if v_institution is not null then
      update public.affiliations a
         set status = 'active', institution_id = v_institution, campus_id = v_campus,
             campus_locked = v_campus is not null
       where a.id = v_aff.id;
    end if;
    v_institution := null;
    v_campus := null;
  end loop;

  update public.domain_requests d
     set status = 'approved', reviewed_at = now()
   where d.status = 'pending'
     and exists (select 1 from public.resolve_email_domain('x@' || d.domain));
end;
$$;
