/* Configuration des comptes (Supabase).
   Colle ici l'URL du projet et la clé publique « anon » (Project Settings > API).
   La clé anon est faite pour être publique : la sécurité vient des règles
   d'accès (RLS) définies dans supabase/schema.sql. Ne mets JAMAIS ici la clé
   « service_role ». Tant que ces deux valeurs sont vides, les jeux marchent
   normalement, sans comptes. */
window.JEUX_CONFIG = {
  supabaseUrl: 'https://jffljvwpivwzxawsdxbs.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpmZmxqdndwaXZ3enhhd3NkeGJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5Mjk5NDcsImV4cCI6MjExMTUwNTk0N30.-0e7-i9Yw2Et0AIMXvlkDDbNzu5Q_wBA52zo0rIGMKs'
};
