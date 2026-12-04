"""Model registry — imports all ORM models so Base.metadata discovers them."""

from backend.falcon.models.evidence import Evidence, EvidenceType, EvidenceStatus
from backend.falcon.models.scan import Scan, ScanType, ScanStatus
from backend.falcon.models.partition import Partition, FilesystemType
from backend.falcon.models.mft_entry import MFTEntry, MFTEntryStatus
from backend.falcon.models.fragment import Fragment, FragmentStatus
from backend.falcon.models.fragment_feature import FragmentFeature
from backend.falcon.models.fragment_match import FragmentMatch
from backend.falcon.models.artifact import Artifact, RecoveryMethod, ArtifactStatus
from backend.falcon.models.report import Report, ReportFormat, ReportStatus
from backend.falcon.models.llm_interaction import LLMInteraction, LLMProvider, LLMInteractionType
from backend.falcon.models.anomaly import Anomaly, AnomalyType, AnomalySeverity
from backend.falcon.models.embedding import Embedding
from backend.falcon.models.artifact_integrity import ArtifactIntegrity, IntegrityStatus
from backend.falcon.models.classification import Classification

__all__ = [
    # Core models
    "Evidence", "EvidenceType", "EvidenceStatus",
    "Scan", "ScanType", "ScanStatus",
    "Partition", "FilesystemType",
    "MFTEntry", "MFTEntryStatus",
    "Fragment", "FragmentStatus",
    "FragmentFeature",
    "FragmentMatch",
    "Artifact", "RecoveryMethod", "ArtifactStatus",
    # Supplementary models
    "Report", "ReportFormat", "ReportStatus",
    "LLMInteraction", "LLMProvider", "LLMInteractionType",
    "Anomaly", "AnomalyType", "AnomalySeverity",
    "Embedding",
    "ArtifactIntegrity", "IntegrityStatus",
    "Classification",
]
