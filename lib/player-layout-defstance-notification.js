const { playerPagePath } = require("./player-profile");

const PLAYER_LAYOUT_DEFSTANCE_NOTIFICATION_ID = "announcement:player-layout-defstance";

function buildPlayerLayoutDefStanceNotification() {
  return {
    id: PLAYER_LAYOUT_DEFSTANCE_NOTIFICATION_ID,
    type: "feature_announcement",
    category: "feature",
    titleKey: "notif.playerLayoutDefStance.title",
    messageKey: "notif.playerLayoutDefStance.message",
    title: "New /player layout + Defensive Stance",
    message: "/player gets a cleaner card: cutoffs now show how many points you're missing, Dungeon/Remaining/DPS columns are sortable, and equipment is collapsible. Defensive Stance (386208) is now tracked under Defensives for Arms and Fury warriors.",
    url: playerPagePath("Kübi", "dalaran")
  };
}

module.exports = {
  PLAYER_LAYOUT_DEFSTANCE_NOTIFICATION_ID,
  buildPlayerLayoutDefStanceNotification
};
