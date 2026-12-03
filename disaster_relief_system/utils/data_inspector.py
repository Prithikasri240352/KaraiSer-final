"""
Dataset Inspector for Disaster Relief System
Analyzes CSV structure and identifies potential issues
"""
import pandas as pd
import numpy as np
from pathlib import Path
from typing import Dict, List, Tuple
import warnings
warnings.filterwarnings('ignore')


class DatasetInspector:
    """Inspect and analyze disaster relief datasets"""
    
    def __init__(self, data_dir: str = "data"):
        self.data_dir = Path(data_dir)
        
    def inspect_csv(self, filepath: str) -> Dict:
        """Inspect a single CSV file"""
        df = pd.read_csv(filepath)
        
        info = {
            'filename': Path(filepath).name,
            'shape': df.shape,
            'columns': list(df.columns),
            'dtypes': df.dtypes.to_dict(),
            'missing_pct': (df.isnull().sum() / len(df) * 100).to_dict(),
            'numeric_cols': df.select_dtypes(include=[np.number]).columns.tolist(),
            'categorical_cols': df.select_dtypes(include=['object']).columns.tolist(),
            'head': df.head(3).to_dict(),
            'unique_counts': {col: df[col].nunique() for col in df.columns}
        }
        
        return info, df
    
    def detect_leakage_risk(self, df: pd.DataFrame, target_col: str = None) -> List[str]:
        """Identify columns that might cause data leakage"""
        risky_cols = []
        
        # Check for ID-like columns
        for col in df.columns:
            # Perfect correlation with target
            if target_col and col != target_col:
                try:
                    if df[col].dtype in [np.float64, np.int64]:
                        corr = abs(df[col].corr(df[target_col]))
                        if corr > 0.99:
                            risky_cols.append(f"{col} (perfect correlation: {corr:.4f})")
                except:
                    pass
            
            # Unique identifier columns
            if df[col].nunique() == len(df):
                risky_cols.append(f"{col} (unique identifier)")
                
            # Timestamp/date columns that might leak
            if 'date' in col.lower() or 'time' in col.lower() or 'id' in col.lower():
                risky_cols.append(f"{col} (potential temporal/ID leakage)")
        
        return risky_cols
    
    def identify_spatial_columns(self, df: pd.DataFrame) -> Dict[str, List[str]]:
        """Identify spatial/geographic columns"""
        spatial_info = {
            'coordinates': [],
            'location_names': [],
            'zones': []
        }
        
        for col in df.columns:
            col_lower = col.lower()
            if any(x in col_lower for x in ['lat', 'latitude', 'lng', 'lon', 'longitude']):
                spatial_info['coordinates'].append(col)
            elif any(x in col_lower for x in ['location', 'place', 'area', 'region']):
                spatial_info['location_names'].append(col)
            elif any(x in col_lower for x in ['zone', 'district', 'ward']):
                spatial_info['zones'].append(col)
                
        return spatial_info
    
    def print_report(self, info: Dict, df: pd.DataFrame):
        """Print comprehensive dataset report"""
        print(f"\n{'='*80}")
        print(f"📊 DATASET: {info['filename']}")
        print(f"{'='*80}")
        print(f"Shape: {info['shape'][0]} rows × {info['shape'][1]} columns")
        print(f"\n📋 Columns ({len(info['columns'])}):")
        for i, col in enumerate(info['columns'], 1):
            dtype = info['dtypes'][col]
            missing = info['missing_pct'][col]
            unique = info['unique_counts'][col]
            print(f"  {i:2d}. {col:40s} | {str(dtype):10s} | Missing: {missing:5.1f}% | Unique: {unique}")
        
        # Spatial analysis
        spatial = self.identify_spatial_columns(df)
        print(f"\n🌍 Spatial Columns:")
        print(f"  Coordinates: {spatial['coordinates'] or 'None detected'}")
        print(f"  Locations: {spatial['location_names'] or 'None detected'}")
        print(f"  Zones: {spatial['zones'] or 'None detected'}")
        
        # Leakage detection
        leakage = self.detect_leakage_risk(df)
        if leakage:
            print(f"\n⚠️  DATA LEAKAGE RISKS:")
            for risk in leakage:
                print(f"  - {risk}")
        
        # Basic statistics
        print(f"\n📈 Numeric Summary:")
        numeric_cols = info['numeric_cols'][:5]  # Show first 5
        if numeric_cols:
            print(df[numeric_cols].describe().to_string())
        
        print(f"\n{'='*80}\n")


def main():
    """Main inspection routine"""
    inspector = DatasetInspector()
    
    # Inspect both datasets
    datasets = [
        "wfs-census-2026-09-29.csv",
        "Flood-0.csv"
    ]
    
    all_data = {}
    
    for dataset in datasets:
        try:
            info, df = inspector.inspect_csv(dataset)
            inspector.print_report(info, df)
            all_data[dataset] = df
        except FileNotFoundError:
            print(f"⚠️  File not found: {dataset}")
        except Exception as e:
            print(f"❌ Error inspecting {dataset}: {str(e)}")
    
    return all_data


if __name__ == "__main__":
    main()
