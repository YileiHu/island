import type Database from "better-sqlite3";

export function createCatalog(db: Database.Database) {
  db.exec(`
    CREATE TABLE library_repositories (
      repo_id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('note','pdf','canvas')),
      role_key TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      organization_rev INTEGER NOT NULL DEFAULT 1,
      catalog_rev INTEGER NOT NULL DEFAULT 1, UNIQUE(repo_id,kind)
    );
    CREATE TABLE library_resources (
      resource_id TEXT PRIMARY KEY NOT NULL, repo_id TEXT NOT NULL, kind TEXT NOT NULL,
      title TEXT NOT NULL, added_at TEXT, modified_at TEXT, byte_size INTEGER,
      revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0), content_rev INTEGER NOT NULL CHECK(content_rev>=0),
      lifecycle TEXT NOT NULL DEFAULT 'active' CHECK(lifecycle IN ('active','removed','deleted')),
      retired_at TEXT, origin TEXT NOT NULL, UNIQUE(repo_id,resource_id),
      FOREIGN KEY(repo_id,kind) REFERENCES library_repositories(repo_id,kind)
    );
    CREATE INDEX library_modified ON library_resources(repo_id,lifecycle,modified_at,resource_id);
    CREATE INDEX library_titles ON library_resources(repo_id,lifecycle,title COLLATE NOCASE,resource_id);
    CREATE TABLE library_local_files (
      resource_id TEXT PRIMARY KEY NOT NULL, repo_id TEXT NOT NULL, relative_path TEXT NOT NULL, path_key TEXT NOT NULL,
      root_key TEXT, file_key TEXT, content_sha256 TEXT, digest_rev INTEGER,
      availability TEXT NOT NULL CHECK(availability IN ('unknown','present','missing','unreadable','suspect')),
      UNIQUE(repo_id,path_key),
      FOREIGN KEY(repo_id,resource_id) REFERENCES library_resources(repo_id,resource_id)
    );
    CREATE INDEX library_identity ON library_local_files(repo_id,root_key,file_key);
    CREATE TABLE library_issues (
      resource_id TEXT NOT NULL REFERENCES library_resources(resource_id), issue_code TEXT NOT NULL,
      evidence_rev INTEGER NOT NULL, observed_at TEXT NOT NULL, first_seen_at TEXT NOT NULL,
      PRIMARY KEY(resource_id,issue_code)
    );
    CREATE INDEX library_reasons ON library_issues(issue_code,resource_id);
    CREATE TABLE library_collections (
      collection_id TEXT PRIMARY KEY NOT NULL, repo_id TEXT NOT NULL REFERENCES library_repositories(repo_id),
      parent_id TEXT, kind TEXT NOT NULL, name TEXT NOT NULL, icon TEXT, color TEXT, position INTEGER NOT NULL,
      UNIQUE(repo_id,collection_id), FOREIGN KEY(repo_id,parent_id) REFERENCES library_collections(repo_id,collection_id),
      CHECK((parent_id IS NULL AND kind='collection') OR (parent_id IS NOT NULL AND kind='group' AND parent_id<>collection_id))
    );
    CREATE INDEX library_tree ON library_collections(repo_id,parent_id,position,collection_id);
    CREATE TABLE library_memberships (
      resource_id TEXT PRIMARY KEY NOT NULL, repo_id TEXT NOT NULL, collection_id TEXT NOT NULL, position INTEGER NOT NULL,
      FOREIGN KEY(repo_id,resource_id) REFERENCES library_resources(repo_id,resource_id),
      FOREIGN KEY(repo_id,collection_id) REFERENCES library_collections(repo_id,collection_id)
    );
    CREATE INDEX library_members ON library_memberships(repo_id,collection_id,position,resource_id);
    CREATE TABLE library_pdf_bindings (
      resource_id TEXT PRIMARY KEY NOT NULL REFERENCES library_resources(resource_id),
      pdf_id INTEGER NOT NULL UNIQUE REFERENCES pdf_documents(id)
    );
    CREATE TABLE library_operations (
      operation_id TEXT PRIMARY KEY NOT NULL, batch_id TEXT, command TEXT NOT NULL, target_kind TEXT NOT NULL,
      target_id TEXT NOT NULL, source TEXT NOT NULL, input_fingerprint TEXT NOT NULL, base_rev INTEGER,
      result_rev INTEGER, phase TEXT NOT NULL, created_at TEXT NOT NULL, result_code TEXT, recovery_data TEXT
    );
    CREATE INDEX library_batches ON library_operations(batch_id);
    CREATE INDEX library_pending ON library_operations(phase);
    CREATE TABLE library_migrations (
      version INTEGER PRIMARY KEY, migration_id TEXT NOT NULL UNIQUE, completed_at TEXT NOT NULL,
      source_version INTEGER NOT NULL, counts_json TEXT NOT NULL, mapping_digest TEXT NOT NULL
    );
  `);
}

// Main and the read-only search worker use the same Catalog projections.
export function installResourceViews(db: Database.Database) {
  db.exec(`
    CREATE TEMP VIEW note_index AS
      SELECT n.id,n.resource_id,'Notes/' || json_extract(v.value,'$.directory') AS vault_path,
        'Notes/' || json_extract(v.value,'$.directory') || '/' || f.relative_path AS path,
        r.title,n.content,n.tags,r.modified_at
      FROM json_each((SELECT value FROM settings WHERE key='vault_paths')) v
      JOIN library_repositories p ON p.role_key='note/' || json_extract(v.value,'$.id')
      JOIN library_resources r ON r.repo_id=p.repo_id
      JOIN library_local_files f ON f.resource_id=r.resource_id
      JOIN notes n ON n.resource_id=r.resource_id
      WHERE p.active=1 AND r.kind='note' AND r.lifecycle='active' AND f.availability='present';
    CREATE TEMP VIEW pdf_index AS
      SELECT d.id,d.page_count,d.cover_path,d.cover_version,d.cover_custom,d.cover_dirty,b.resource_id,'PDFs' AS repo_path,'PDFs/' || f.relative_path AS path,
        f.relative_path AS rel_path,r.title,r.byte_size AS file_size,r.modified_at,r.added_at
      FROM pdf_documents d JOIN library_pdf_bindings b ON b.pdf_id=d.id
      JOIN library_resources r ON r.resource_id=b.resource_id
      JOIN library_local_files f ON f.resource_id=r.resource_id
      JOIN library_repositories p ON p.repo_id=r.repo_id
      WHERE p.active=1 AND r.kind='pdf' AND r.lifecycle='active' AND f.availability='present';
    CREATE TEMP VIEW canvas_index AS
      SELECT f.relative_path,r.title,r.modified_at FROM library_resources r
      JOIN library_local_files f USING(resource_id,repo_id)
      JOIN library_repositories p USING(repo_id)
      WHERE p.active=1 AND r.kind='canvas' AND r.lifecycle='active' AND f.availability='present';
  `);
}
