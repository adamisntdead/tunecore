import pandas as pd,sys
a=pd.read_csv(sys.argv[1]);a['delta']=a.out_dB-a.input_dB;a['clock']=(abs(a.step/a.ref_step-1)<.1).astype(int)
print(a.groupby('mix')[['pitch','pc','delta','out_dB','clock']].mean().round(3))
print(a.groupby('mix').sum().iloc[:,7:15])
print(a.sum().iloc[8:16])
