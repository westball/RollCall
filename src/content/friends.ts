/** Authored, visual-only friend staging. Friends are never colliders and never block doors. */
export const FRIEND_SEATS = { kit: { x: 2.8, z: 5.65 }, june: { x: 7.4, z: 5.25 } };
/** After introStep 'door': [x, z] waypoints at about 5 m/s into the service passage. */
export const FRIEND_RUN = {
  june: [[7.4, 5.25], [8.6, 6.6], [10.5, 7.2], [11.2, 9], [10.7, 13.2], [9, 13.2]],
  kit: [[2.8, 5.65], [4.2, 7], [8.8, 7.1], [11, 7.6], [11.2, 10], [10.7, 13.2], [9, 13.2]]
};
