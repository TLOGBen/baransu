---- MODULE GitAccount ----
EXTENDS Naturals

D == {"T", "G", "C"}
NoneD == "none"

VARIABLES hist, host, self, author, intended
vars == <<hist, host, self, author, intended>>

Total == hist["T"] + hist["G"] + hist["C"]
Majority == IF \E d \in D : hist[d] * 2 > Total THEN CHOOSE d \in D : hist[d] * 2 > Total ELSE NoneD

Fits(d) == IF host = d THEN 1 ELSE IF Majority # NoneD THEN (IF d = Majority THEN 1 ELSE 0) ELSE 2
RepoWhy == Fits(author) = 0
SelfWhy == self # NoneD /\ self # author /\ Fits(self) # 0
Warn == RepoWhy \/ SelfWhy

Init ==
  /\ hist \in [D -> 0..2]
  /\ host \in D \cup {NoneD}
  /\ self \in D \cup {NoneD}
  /\ author \in D
  /\ intended \in D
Next == UNCHANGED vars
Spec == Init /\ [][Next]_vars

KnownBlind == Fits(author) # 0 /\ (self = NoneD \/ self = author \/ Fits(self) = 0)
KnownSwitch == self # NoneD /\ self # author /\ Fits(self) # 0
KnownNuisance == Fits(author) = 0 \/ KnownSwitch

R2_Catch == (author # intended) => (Warn \/ KnownBlind)
R1_Quiet == (author = intended) => (~Warn \/ KnownNuisance)
====
