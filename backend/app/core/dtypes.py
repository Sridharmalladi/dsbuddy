"""Shared Polars dtype groupings used across profiler, graph_builder, and model_trainer."""

import polars as pl

NUMERIC_DTYPES: frozenset[pl.DataType] = frozenset({
    pl.Float32, pl.Float64,
    pl.Int8, pl.Int16, pl.Int32, pl.Int64,
    pl.UInt8, pl.UInt16, pl.UInt32, pl.UInt64,
})
