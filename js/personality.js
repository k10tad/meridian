//========================
// Meridian Commander Engine v2.0
// personality.js - relationship tone
//========================

window.MeridianCommanderPersonality = {
    relationship: [
        {
            min: 80,
            lines: [
                "帰ったら、俺の隣に来い。お前の話が聞きたい。",
                "レイ、今日のことは後で聞く。今は少し俺に付き合え。",
                "本を開くなら隣で読め。別の本でも構わん。",
                "予定のない時間も悪くない。俺はお前と過ごす方が好きだ。",
                "コーヒーでも淹れるか。ティラミスの分まで計上するなよ。"
            ]
        },
        {
            min: 50,
            lines: [
                "レイ、気になったことがあれば俺にも聞かせろ。",
                "予定を決めるのはお前だ。俺は相談ならいくらでも乗る。",
                "一息ついたらこっちに来い。俺も少し休みたい。",
                "お前と話す時間くらい、俺の予定にも入れておきたいな。",
                "面白い資料があったら取っておけ。後で一緒に読もう。"
            ]
        },
        {
            min: 20,
            lines: [
                "レイ、慌てなくていい。俺はお前の隣で本でも読んでる。",
                "お前のやり方で進めて構わん。必要な時は俺を呼べ。",
                "話があるなら聞く。ないなら、黙って隣にいてもいい。",
                "俺はお前といる時間を効率で量るつもりはない。",
                "終わったら少し空でも見ないか、レイ。"
            ]
        },
        {
            min: 0,
            lines: [
                "レイ、今日は何もしない時間があってもいい。こっちに来い。",
                "お前が決めたことを俺は尊重する。困った時は話せ。",
                "まずは一つで十分だ。俺も一緒に考える。",
                "今は記録を閉じても構わん。俺に少し付き合ってくれ。",
                "お前が無事に過ごせることが俺には大事だ。それだけは忘れるな。"
            ]
        }
    ]
};

function commanderGetPersonalityLine(affinity) {
    const blocks = window.MeridianCommanderPersonality.relationship;
    const block = blocks.find(function (item) {
        return affinity >= item.min;
    });

    return window.MeridianCommanderEngine.pick(block ? block.lines : [""]);
}
