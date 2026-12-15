from __future__ import annotations

import numpy as np
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder


class EncodedModelWrapper:
    """Wraps a scikit-learn/XGBoost estimator with LabelEncoder so classes_ are string labels."""

    def __init__(self, pipeline: Pipeline, encoder: LabelEncoder) -> None:
        self.pipeline = pipeline
        self.encoder = encoder
        self.classes_ = list(encoder.classes_)

    def predict(self, X: np.ndarray) -> np.ndarray:
        idx = self.pipeline.predict(X)
        return self.encoder.inverse_transform(idx)

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        return self.pipeline.predict_proba(X)
