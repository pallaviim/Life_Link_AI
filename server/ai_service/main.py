"""Explainable, non-synthetic LifeLink demand forecast API."""
from datetime import date, timedelta
from typing import Any
import os
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error

app = FastAPI(title="LifeLink demand forecasting", version="1.0.0")

class ForecastRequest(BaseModel):
    history: list[dict[str, Any]]
    periodDays: int = 30
    region: str | None = None

@app.get("/health")
def health(): return {"ok": True, "model": "linear-trend-monthly-v1"}

@app.post("/forecast")
def forecast(body: ForecastRequest):
    if body.periodDays < 1 or body.periodDays > 180: raise HTTPException(400, "periodDays must be between 1 and 180")
    df = pd.DataFrame(body.history)
    if df.empty or not {"date", "bloodGroup", "region", "units"}.issubset(df.columns):
        return {"status": "insufficient_data", "reason": "Historical request records are unavailable." , "predictions": []}
    df["date"] = pd.to_datetime(df["date"], errors="coerce", utc=True)
    df["units"] = pd.to_numeric(df["units"], errors="coerce")
    df = df.dropna(subset=["date", "units", "bloodGroup", "region"])
    if body.region:
        aliases = {"bangalore": "bengaluru", "mysore": "mysuru", "mangalore": "mangaluru"}
        requested = aliases.get(body.region.strip().lower(), body.region.strip().lower())
        df = df[df["region"].astype(str).str.strip().str.lower() == requested]
        if df.empty:
            return {"status": "insufficient_data", "reason": "No verified request history exists for the requested region.", "predictions": []}
    df["month"] = df.date.dt.tz_localize(None).dt.to_period("M").astype(str)
    grouped = df.groupby(["bloodGroup", "region", "month"], as_index=False).units.sum()
    output=[]; evaluated=[]; end=date.today(); start=end+timedelta(days=1); stop=end+timedelta(days=body.periodDays)
    for (group, region), rows in grouped.groupby(["bloodGroup", "region"]):
        rows=rows.sort_values("month");
        if rows.month.nunique() < 6: continue
        y=rows.units.to_numpy(dtype=float); x=list(range(len(y)))
        # Ordered holdout: train on the past, evaluate on the latest 2 monthly bins.
        split=len(y)-2; model=LinearRegression().fit([[v] for v in x[:split]], y[:split]); predicted=model.predict([[v] for v in x[split:]])
        evaluated.extend(abs(predicted-y[split:]).tolist())
        final=LinearRegression().fit([[v] for v in x],y); monthly=max(0.0,float(final.predict([[len(y)+i] for i in range(max(1,round(body.periodDays/30))) ]).sum()))
        output.append({"bloodGroup":str(group),"region":str(region),"periodStart":start.isoformat(),"periodEnd":stop.isoformat(),"estimatedDemand":round(monthly,1),"availableRecordedStock":None,"shortageLevel":"needs_inventory_data","confidence":None,"evaluation":{"method":"expanding chronological holdout (last 2 months)","maeUnits":round(mean_absolute_error(y[split:],predicted),2)},"recommendedAction":"Review current verified inventory and consider a local donation drive; recorded stock was not supplied."})
    if not output: return {"status":"insufficient_data","reason":"At least 6 distinct monthly observations per blood-group and region are required.","predictions":[]}
    return {"status":"ok","model":"scikit-learn LinearRegression monthly trend v1","periodDays":body.periodDays,"evaluation":{"method":"chronological holdout; latest 2 bins","maeUnits":round(sum(evaluated)/len(evaluated),2) if evaluated else None},"predictions":output}
