"""desktop_system_tables

Revision ID: 0002_desktop_system_tables
Revises: 0001_initial_schema
Create Date: 2026-12-05 12:15:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '0002_desktop_system_tables'
down_revision = '0001_initial_schema'
branch_labels = None
depends_on = None


def _uuid_type(dialect_name: str):
    if dialect_name == 'postgresql':
        return postgresql.UUID(as_uuid=True)
    return sa.CHAR(36)


def upgrade() -> None:
    bind = op.get_bind()
    dialect = bind.dialect.name
    uuid_col = _uuid_type(dialect)

    # 1. vault_entries
    op.create_table(
        'vault_entries',
        sa.Column('id', uuid_col, primary_key=True),
        sa.Column('full_path_key', sa.String(length=1024), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('directory', sa.String(length=1024), nullable=False),
        sa.Column('full_path', sa.String(length=1024), nullable=False),
        sa.Column('size', sa.BigInteger(), nullable=False, server_default='0'),
        sa.Column('sha256', sa.String(length=64), nullable=False, server_default=''),
        sa.Column('extension', sa.String(length=32), nullable=False, server_default=''),
        sa.Column('last_modified', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('last_modified_str', sa.String(length=32), nullable=False, server_default='N/A'),
        sa.Column('vault_path', sa.String(length=1024), nullable=False, server_default=''),
        sa.Column('status', sa.String(length=32), nullable=False, server_default='protected'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.CheckConstraint("status IN ('protected', 'deleted', 'restored')", name='ck_vault_entries_status'),
        sa.UniqueConstraint('full_path_key', name='uq_vault_entries_full_path_key'),
    )
    op.create_index('ix_vault_entries_full_path_key', 'vault_entries', ['full_path_key'], unique=True)
    op.create_index('ix_vault_entries_name', 'vault_entries', ['name'])
    op.create_index('ix_vault_entries_directory', 'vault_entries', ['directory'])
    op.create_index('ix_vault_entries_sha256', 'vault_entries', ['sha256'])
    op.create_index('ix_vault_entries_extension', 'vault_entries', ['extension'])
    op.create_index('ix_vault_entries_last_modified', 'vault_entries', ['last_modified'])
    op.create_index('ix_vault_entries_status', 'vault_entries', ['status'])

    # 2. pending_deletions
    op.create_table(
        'pending_deletions',
        sa.Column('id', uuid_col, primary_key=True),
        sa.Column('entry_id', sa.String(length=1200), nullable=False),
        sa.Column('full_path_key', sa.String(length=1024), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('directory', sa.String(length=1024), nullable=False),
        sa.Column('full_path', sa.String(length=1024), nullable=False),
        sa.Column('size', sa.BigInteger(), nullable=False, server_default='0'),
        sa.Column('detected_at', sa.String(length=32), nullable=False),
        sa.Column('status', sa.String(length=32), nullable=False, server_default='pending'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.CheckConstraint("status IN ('pending', 'restored', 'dismissed')", name='ck_pending_deletions_status'),
        sa.UniqueConstraint('entry_id', name='uq_pending_deletions_entry_id'),
        sa.UniqueConstraint('full_path_key', name='uq_pending_deletions_full_path_key'),
    )
    op.create_index('ix_pending_deletions_entry_id', 'pending_deletions', ['entry_id'], unique=True)
    op.create_index('ix_pending_deletions_full_path_key', 'pending_deletions', ['full_path_key'], unique=True)
    op.create_index('ix_pending_deletions_name', 'pending_deletions', ['name'])
    op.create_index('ix_pending_deletions_status', 'pending_deletions', ['status'])
    op.create_index('ix_pending_deletions_created_at', 'pending_deletions', ['created_at'])

    # 3. system_logs
    op.create_table(
        'system_logs',
        sa.Column('id', sa.BigInteger() if dialect == 'postgresql' else sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('clock', sa.String(length=16), nullable=False),
        sa.Column('level', sa.String(length=16), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
    )
    op.create_index('ix_system_logs_level', 'system_logs', ['level'])
    op.create_index('ix_system_logs_created_at', 'system_logs', ['created_at'])

    # 4. evidence_records
    op.create_table(
        'evidence_records',
        sa.Column('id', uuid_col, primary_key=True),
        sa.Column('entry_key', sa.String(length=1024), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('directory', sa.String(length=1024), nullable=False, server_default=''),
        sa.Column('size', sa.BigInteger(), nullable=False, server_default='0'),
        sa.Column('sha256', sa.String(length=64), nullable=False),
        sa.Column('acquired_at', sa.String(length=32), nullable=False),
        sa.Column('source', sa.String(length=64), nullable=False, server_default='vault'),
        sa.Column('verified', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=False),
        sa.UniqueConstraint('entry_key', name='uq_evidence_records_entry_key'),
    )
    op.create_index('ix_evidence_records_entry_key', 'evidence_records', ['entry_key'], unique=True)
    op.create_index('ix_evidence_records_name', 'evidence_records', ['name'])
    op.create_index('ix_evidence_records_sha256', 'evidence_records', ['sha256'])
    op.create_index('ix_evidence_records_created_at', 'evidence_records', ['created_at'])


def downgrade() -> None:
    op.drop_table('evidence_records')
    op.drop_table('system_logs')
    op.drop_table('pending_deletions')
    op.drop_table('vault_entries')
