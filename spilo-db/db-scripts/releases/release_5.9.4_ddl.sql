----
-- MALS2-125 - Attaching PDFs to individual licence records
----
-- Staff can attach PDFs (e.g. scanned inspection reports, follow-ups) to any
-- licence. A licence may have many attachments. Each has a free-text title
-- (max 256 characters) and the PDF itself, stored in the database as bytea.
-- Upload, replace and delete are limited to SYSTEM_ADMIN and INSPECTOR by the
-- application; all roles can view and download.
--
-- The maximum file size (5 MB to start) is enforced and configured in the
-- application, not here, so it can change without a DB script.
--
-- Renewals update the licence row in place, so attachments stay with the
-- licence across renewals. Replacing a file updates the row; update_userid and
-- update_timestamp record who replaced it and when.

CREATE TABLE mals_app.mal_licence_attachment (
	id int4 NOT NULL GENERATED ALWAYS AS IDENTITY,
	licence_id int4 NOT NULL,
	title varchar(256) NOT NULL,
	file_name varchar(255) NOT NULL,
	mime_type varchar(100) NOT NULL DEFAULT 'application/pdf',
	file_size int4 NOT NULL,
	document_binary bytea NOT NULL,
	create_userid varchar(63) NOT NULL,
	create_timestamp timestamp NOT NULL,
	update_userid varchar(63) NOT NULL,
	update_timestamp timestamp NOT NULL,
	CONSTRAINT mal_licence_attachment_pkey PRIMARY KEY (id),
	CONSTRAINT licatt_lic_fk FOREIGN KEY (licence_id) REFERENCES mals_app.mal_licence(id),
	CONSTRAINT licatt_title_not_blank_chk CHECK (btrim(title) <> ''),
	CONSTRAINT licatt_file_size_chk CHECK (file_size > 0)
);
CREATE INDEX mal_licatt_licence_id_idx ON mals_app.mal_licence_attachment USING btree (licence_id);

-- PDFs are already compressed, so skip TOAST compression and store the bytes
-- out of line as-is.
ALTER TABLE mals_app.mal_licence_attachment ALTER COLUMN document_binary SET STORAGE EXTERNAL;

COMMENT ON TABLE mals_app.mal_licence_attachment IS 'A Licence may have one or more PDF attachments associated with it.';
COMMENT ON COLUMN mals_app.mal_licence_attachment.title IS 'Free-text title entered by the user, e.g. Inspection report, Follow up.';
COMMENT ON COLUMN mals_app.mal_licence_attachment.file_name IS 'Original file name of the uploaded PDF, used when downloading.';
COMMENT ON COLUMN mals_app.mal_licence_attachment.file_size IS 'Size of document_binary in bytes.';
COMMENT ON COLUMN mals_app.mal_licence_attachment.document_binary IS 'The PDF file contents.';

-- Table Triggers

create trigger mal_trg_licence_attachment_biu before
insert
    or
update
    on
    mals_app.mal_licence_attachment for each row execute function mals_app.fn_update_audit_columns();

-- Permissions

ALTER TABLE mals_app.mal_licence_attachment OWNER TO mals;
GRANT ALL ON TABLE mals_app.mal_licence_attachment TO mals;
GRANT UPDATE, SELECT, DELETE, INSERT ON TABLE mals_app.mal_licence_attachment TO mals_app_role;
