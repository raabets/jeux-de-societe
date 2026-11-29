/* Configuration des comptes (Supabase).
   Colle ici l'URL du projet et la clé publique « anon » (Project Settings > API).
   La clé anon est faite pour être publique : la sécurité vient des règles
   d'accès (RLS) définies dans supabase/schema.sql. Ne mets JAMAIS ici la clé
   « service_role ». Tant que ces deux valeurs sont vides, les jeux marchent
   normalement, sans comptes. */
window.JEUX_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: ''
};
